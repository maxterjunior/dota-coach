import { ConstantsClient } from "./api/constants";
import { HttpClient, type FetchLike } from "./api/http";
import { OpenDotaProvider } from "./api/opendota";
import type { ItemParts, LiveItemPlan } from "./live";
import { itemChanges, removedItemIds, type ItemChanges } from "./removedItems";
import { StratzClient, type SynergyRow } from "./api/stratz";
import type {
  ConstAbility,
  ConstHero,
  ConstItem,
  DurationRow,
  HeroStatsRow,
  ItemPopularity,
  MatchDetail,
  MatchupRow,
  PatchNotes,
  PlayerProfile,
  RecentMatch,
  StatsProvider,
} from "./api/types";
import { ValvePatchClient } from "./api/valvePatches";
import { suggestBuild, type BuildSuggestion } from "./build";
import { DataCache, type Cached } from "./cache";
import { rankName } from "./account";
import { DotaCoachError } from "./errors";
import { HeroIndex, STEAM_CDN, type HeroInfo } from "./heroes";
import { PatchService, summarizePatchNotes, type ChangeSummary } from "./patch";
import { analyzeDraft, type DraftAnalysis } from "./recommender/analyzeDraft";
import { recommendPick, type Recommendation, type Vulnerability } from "./recommender/recommendPick";
import { buildPositionShares, positionFit, type PositionShares } from "./recommender/roles";
import { picksLeftInRound, recommendRound, roundFromAllies, ROUND_PICKS, vulnerability, type Round, type RoundResult } from "./recommender/rounds";
import { buildProfile, damageProfile, powerCurve, type DamageProfile, type HeroProfile, type PowerCurve } from "./recommender/roles";
import { mergeWeights, type DeepPartial, type Weights } from "./recommender/weights";
import { isParsed, pickPlayer, reviewMatch, type MatchReview } from "./review";
import { ANY_PATCH, type Storage } from "./storage/Storage";

/**
 * Fachada principal: une clientes de API, caché, detección de parche y recomendador.
 * El servidor MCP (y luego la app Tauri) solo hablan con esta clase.
 *
 * Todas las respuestas llevan `meta`: parche, tamaño de muestra, fecha de los datos
 * y avisos (muestra baja, parche reciente, datos de caché por fallo de la API...).
 */
export interface ResultMeta {
  patch: string;
  patchReleasedAt: number;
  source: string;
  /** Partidas en las que se basa el resultado (si aplica). */
  sampleSize: number | null;
  /** Fecha del dato más antiguo usado (ms). */
  dataFetchedAt: number;
  stale: boolean;
  warnings: string[];
}

export interface WithMeta<T> {
  data: T;
  meta: ResultMeta;
}

export interface DotaCoachOptions {
  storage: Storage;
  fetch: FetchLike;
  openDotaApiKey?: string;
  /** Token de STRATZ (opcional): da en qué posición 1-5 se juega cada héroe. Sin él se usan los roles. */
  stratzApiToken?: string;
  /** Tu Steam account ID (32 bits), para review_match y "Mis partidas". */
  accountId?: number;
  /** Tu pool de héroes por defecto (si una consulta no indica uno). */
  pool?: string[];
  weights?: DeepPartial<Weights>;
  now?: () => number;
  /** Para tests: proveedores ya construidos. */
  provider?: StatsProvider;
  httpOptions?: { minIntervalMs?: number; retries?: number; baseDelayMs?: number; sleep?: (ms: number) => Promise<void> };
}

const HOUR = 3600_000;
const TTL = {
  heroStats: 6 * HOUR,
  matchups: 24 * HOUR,
  positions: 24 * HOUR,
  synergy: 24 * HOUR,
  itemPop: 24 * HOUR,
  durations: 24 * HOUR,
  constants: 24 * HOUR,
  notes: 24 * HOUR,
  recent: 10 * 60_000,
  player: 6 * HOUR,
  match: Number.POSITIVE_INFINITY,
};

export const BRACKETS = ["Heraldo", "Guardián", "Cruzado", "Arconte", "Leyenda", "Ancestro", "Divino", "Inmortal"];

interface Constants {
  patch: string;
  index: HeroIndex;
  profiles: HeroProfile[];
  items: Record<string, ConstItem>;
  itemIds: Record<string, string>;
  /** id de habilidad → nombre (para las notas de parche). */
  abilityNames: Record<string, string>;
  fetchedAt: number;
}

/** Recolecta avisos y fechas de los datos usados en una respuesta. */
class MetaCollector {
  warnings = new Set<string>();
  oldest = Number.POSITIVE_INFINITY;
  stale = false;
  add<T>(c: Cached<T>): T {
    if (c.warning) this.warnings.add(c.warning);
    if (c.stale) this.stale = true;
    this.oldest = Math.min(this.oldest, c.fetchedAt);
    return c.data;
  }
}

export class DotaCoach {
  readonly weights: Weights;
  private readonly cache: DataCache;
  private readonly provider: StatsProvider;
  private readonly constantsClient: ConstantsClient;
  private readonly valve: ValvePatchClient;
  private readonly stratz: StratzClient | null;
  private readonly patches: PatchService;
  private readonly now: () => number;
  private constants: Constants | null = null;
  /** Vulnerabilidad por héroe, memorizada en RAM por parche (modo rondas). */
  private vulnCache: { patch: string; map: Map<number, Vulnerability | null> } | null = null;
  /** Posiciones de STRATZ ya procesadas, memorizadas en RAM por parche. */
  private sharesCache: { patch: string; fetchedAt: number; shares: PositionShares } | null = null;

  constructor(private readonly opts: DotaCoachOptions) {
    this.now = opts.now ?? Date.now;
    this.weights = mergeWeights(opts.weights);
    this.cache = new DataCache(opts.storage, this.now);
    // Un cliente HTTP por servicio, para que la cola de OpenDota no frene a GitHub/Valve.
    const h = opts.httpOptions ?? {};
    // Sin key: 60 peticiones/min ⇒ una cada 1.1 s. Con key el límite es mucho mayor.
    const odHttp = new HttpClient({ fetch: opts.fetch, minIntervalMs: opts.openDotaApiKey ? 50 : 1100, ...h });
    const otherHttp = new HttpClient({ fetch: opts.fetch, minIntervalMs: 100, ...h });
    this.provider = opts.provider ?? new OpenDotaProvider(odHttp, opts.openDotaApiKey);
    this.constantsClient = new ConstantsClient(otherHttp);
    this.valve = new ValvePatchClient(otherHttp);
    const token = opts.stratzApiToken?.trim();
    this.stratz = token ? new StratzClient(new HttpClient({ fetch: opts.fetch, minIntervalMs: 100, ...h }), token) : null;
    this.patches = new PatchService(opts.storage, this.valve, { now: this.now });
  }

  // -------------------------------------------------------------------------
  // Infraestructura
  // -------------------------------------------------------------------------

  private async start(mc: MetaCollector) {
    const state = await this.patches.ensureCurrent();
    if (state.warning) mc.warnings.add(state.warning);
    if (state.changed) {
      this.constants = null;
      mc.warnings.add(`Detecté un parche nuevo (${state.patch}); se refrescaron los datos.`);
    }
    const days = (this.now() - state.releasedAt) / (24 * HOUR);
    if (state.releasedAt && days < this.weights.lowSample.newPatchDays) {
      mc.warnings.add(
        `El parche ${state.patch} salió hace ${days < 1 ? "menos de un día" : `${Math.floor(days)} día(s)`}: las estadísticas pueden mezclar datos del parche anterior y la muestra del nuevo todavía es baja.`,
      );
    }
    return state;
  }

  private meta(state: { patch: string; releasedAt: number }, mc: MetaCollector, sampleSize: number | null): ResultMeta {
    if (sampleSize !== null && sampleSize < this.weights.lowSample.heroGames) {
      mc.warnings.add(`Muestra baja (${sampleSize} partidas): toma estos números con cautela.`);
    }
    return {
      patch: state.patch,
      patchReleasedAt: state.releasedAt,
      source: this.provider.name,
      sampleSize,
      dataFetchedAt: Number.isFinite(mc.oldest) ? mc.oldest : this.now(),
      stale: mc.stale,
      warnings: [...mc.warnings],
    };
  }

  private get<T>(key: string, patch: string, ttlMs: number, fetcher: () => Promise<T>, label: string, mc: MetaCollector, extra?: { shouldStore?: (d: T) => boolean; force?: boolean }) {
    return this.cache.getOrFetch(key, { patch, ttlMs, fetcher, label, ...extra }).then((c) => mc.add(c));
  }

  /** Constantes del juego + perfiles de héroes, memorizados en RAM por parche. */
  private async loadConstants(patch: string, mc: MetaCollector): Promise<Constants> {
    if (this.constants?.patch === patch) return this.constants;
    const c = this.constantsClient;
    const heroes = await this.get("const:heroes", patch, TTL.constants, () => c.heroes(), "la lista de héroes", mc);
    const items = await this.get("const:items", patch, TTL.constants, () => c.items(), "la lista de ítems", mc);
    const itemIds = await this.get("const:item_ids", patch, TTL.constants, () => c.itemIds(), "los ids de ítems", mc);
    // abilities.json pesa ~2 MB: guardamos solo lo derivado (perfil de daño y nombres por id).
    const { damage, abilityNames } = await this.get(
      "derived:abilities_v2",
      patch,
      TTL.constants,
      async () => {
        const [abilities, heroAbilities, abilityIds] = [await c.abilities(), await c.heroAbilities(), await c.abilityIds()];
        const names: Record<string, string> = {};
        for (const [id, key] of Object.entries(abilityIds)) {
          const dname = abilities[key]?.dname;
          if (dname) names[id] = dname;
        }
        return { damage: computeDamageProfiles(Object.values(heroes), abilities, heroAbilities), abilityNames: names };
      },
      "las habilidades de los héroes",
      mc,
    );
    const index = new HeroIndex(Object.values(heroes));
    const profiles = index
      .all()
      .map((h) => buildProfile(h, damage[h.key] ?? { physical: 0.5, magical: 0.5, pure: 0 }));
    this.constants = { patch, index, profiles, items, itemIds, abilityNames, fetchedAt: this.now() };
    return this.constants;
  }

  private heroStatsRows(patch: string, mc: MetaCollector) {
    return this.get<HeroStatsRow[]>("od:heroStats", patch, TTL.heroStats, () => this.provider.getHeroStats(), "las estadísticas de héroes", mc);
  }
  private matchups(id: number, patch: string, mc: MetaCollector) {
    return this.get<MatchupRow[]>(`od:matchups:${id}`, patch, TTL.matchups, () => this.provider.getMatchups(id), "los matchups", mc);
  }
  private durations(id: number, patch: string, mc: MetaCollector) {
    return this.get<DurationRow[]>(`od:durations:${id}`, patch, TTL.durations, () => this.provider.getDurations(id), "el winrate por duración", mc);
  }
  private itemPopularity(id: number, patch: string, mc: MetaCollector) {
    return this.get<ItemPopularity>(`od:itemPop:${id}`, patch, TTL.itemPop, () => this.provider.getItemPopularity(id), "la popularidad de ítems", mc);
  }

  /**
   * Cuánto se juega cada héroe en cada posición (STRATZ). Devuelve undefined si no hay
   * token o la API falla: entonces positionFit usa los roles + data/positions.json.
   */
  private async positionShares(patch: string, mc: MetaCollector): Promise<PositionShares | undefined> {
    if (!this.stratz) {
      mc.warnings.add("Sin token de STRATZ, la posición de cada héroe se estima con sus roles (menos preciso). Agrégalo en Ajustes o en config.json (stratzApiToken).");
      return undefined;
    }
    const cached = this.sharesCache;
    if (cached?.patch === patch && this.now() - cached.fetchedAt < TTL.positions) return cached.shares;
    const stratz = this.stratz;
    try {
      const rows = await this.get("stratz:positions", patch, TTL.positions, () => stratz.heroPositions(), "las posiciones de STRATZ", mc);
      const shares = buildPositionShares(rows, this.weights);
      this.sharesCache = { patch, fetchedAt: this.now(), shares };
      return shares;
    } catch {
      mc.warnings.add("No pude obtener de STRATZ en qué posición se juega cada héroe: uso sus roles (menos preciso).");
      return undefined;
    }
  }

  /**
   * Sinergia de cada aliado con el resto de héroes (STRATZ). Sin token o si la API falla,
   * devuelve undefined y la sinergia no cuenta en el puntaje.
   */
  private async allySynergy(allyIds: number[], patch: string, mc: MetaCollector): Promise<Map<number, SynergyRow[]> | undefined> {
    if (!allyIds.length) return undefined;
    if (!this.stratz) {
      mc.warnings.add("Sin token de STRATZ no se tiene en cuenta la sinergia con tus aliados. Agrégalo en Ajustes o en config.json (stratzApiToken).");
      return undefined;
    }
    const stratz = this.stratz;
    const out = new Map<number, SynergyRow[]>();
    try {
      for (const id of allyIds) {
        out.set(id, await this.get(`stratz:synergy:${id}`, patch, TTL.synergy, () => stratz.heroSynergy(id), "la sinergia de STRATZ", mc));
      }
      return out;
    } catch {
      mc.warnings.add("No pude obtener de STRATZ la sinergia con tus aliados: no se tiene en cuenta.");
      return out.size ? out : undefined;
    }
  }

  private resolveMany(index: HeroIndex, names: string[] = []): HeroInfo[] {
    const out = names.filter((n) => n.trim()).map((n) => index.resolve(n));
    const dup = out.find((h, i) => out.findIndex((x) => x.id === h.id) !== i);
    if (dup) throw new DotaCoachError(`${dup.name} aparece más de una vez en el draft.`);
    return out;
  }

  private profileOf(c: Constants, id: number): HeroProfile {
    const p = c.profiles.find((x) => x.hero.id === id);
    if (!p) throw new DotaCoachError(`No tengo datos del héroe #${id}.`);
    return p;
  }

  /** Lista de héroes (para buscadores de la interfaz). */
  async listHeroes(): Promise<WithMeta<HeroInfo[]>> {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    return { data: c.index.all(), meta: this.meta(state, mc, null) };
  }

  /**
   * Encaje (0-1) de cada héroe en cada posición: heroId → [pos1 … pos5]. Con token de
   * STRATZ sale de en qué posición se juega de verdad; sin él, de los roles. Sirve para
   * poner a un aliado en su posición más probable.
   */
  async heroPositionFits(): Promise<WithMeta<Record<number, number[]>>> {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const shares = this.stratz ? await this.positionShares(state.patch, mc) : undefined;
    const data: Record<number, number[]> = {};
    for (const h of c.index.all()) data[h.id] = [1, 2, 3, 4, 5].map((p) => positionFit(h, p, shares, this.weights));
    return { data, meta: this.meta(state, mc, null) };
  }

  // -------------------------------------------------------------------------
  // Herramientas
  // -------------------------------------------------------------------------

  async getPatchInfo() {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const notes = await this.get<PatchNotes>(`valve:notes:${state.patch}`, state.patch, TTL.notes, () => this.valve.notes(state.patch, "spanish"), "las notas del parche", mc);
    const s = summarizePatchNotes(notes, (id) => c.abilityNames[String(id)] ?? null);
    const itemInfo = (id: number) => {
      const key = c.itemIds[String(id)];
      const item = key ? c.items[key] : undefined;
      return {
        name: item?.dname || `Ítem #${id}`,
        img: item?.img ? `https://cdn.cloudflare.steamstatic.com${item.img.split("?")[0]}` : undefined,
      };
    };
    const heroes = s.heroes.map((x: ChangeSummary) => {
      const h = c.index.byHeroId(x.id);
      return { ...x, name: c.index.nameOf(x.id), img: h?.img, icon: h?.icon };
    });
    const items = s.items.map((x: ChangeSummary) => ({ ...x, ...itemInfo(x.id) }));
    return {
      data: {
        patch: state.patch,
        releasedAt: state.releasedAt,
        heroes: {
          buffed: heroes.filter((h) => h.verdict === "buff").sort((a, b) => b.score - a.score),
          nerfed: heroes.filter((h) => h.verdict === "nerf").sort((a, b) => a.score - b.score),
          mixed: heroes.filter((h) => h.verdict === "mixto"),
        },
        items: {
          buffed: items.filter((h) => h.verdict === "buff"),
          nerfed: items.filter((h) => h.verdict === "nerf"),
          mixed: items.filter((h) => h.verdict === "mixto"),
        },
        neutralItemsChanged: s.neutralItems,
        general: s.general,
        url: `https://www.dota2.com/patches/${state.patch}`,
      },
      meta: this.meta(state, mc, null),
    };
  }

  async getHeroStats(hero: string) {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const h = c.index.resolve(hero);
    const rows = await this.heroStatsRows(state.patch, mc);
    const row = rows.find((r) => r.id === h.id);
    if (!row) throw new DotaCoachError(`OpenDota no tiene estadísticas de ${h.name} todavía.`);

    // Pickrate = partidas del héroe / partidas totales del rango (picks de todos / 10).
    const brackets = BRACKETS.map((name, i) => {
      const n = i + 1;
      const picks = row[`${n}_pick`] ?? 0;
      const wins = row[`${n}_win`] ?? 0;
      const totalMatches = rows.reduce((s, r) => s + (r[`${n}_pick`] ?? 0), 0) / 10;
      return {
        bracket: name,
        games: picks,
        winrate: picks ? wins / picks : null,
        pickrate: totalMatches ? picks / totalMatches : null,
      };
    }).filter((b) => b.games > 0);
    const games = brackets.reduce((s, b) => s + b.games, 0);
    const wins = BRACKETS.reduce((s, _, i) => s + (row[`${i + 1}_win`] ?? 0), 0);

    return {
      data: {
        hero: h,
        roles: h.roles,
        primaryAttr: h.primaryAttr,
        attackType: h.attackType,
        overall: { games, winrate: games ? wins / games : null },
        brackets,
        pro: { picks: row.pro_pick, wins: row.pro_win, bans: row.pro_ban, winrate: row.pro_pick ? row.pro_win / row.pro_pick : null },
      },
      meta: this.meta(state, mc, games),
    };
  }

  async getMatchups(hero: string, limit = 5) {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const h = c.index.resolve(hero);
    const rows = await this.matchups(h.id, state.patch, mc);
    const w = this.weights;
    const totalGames = rows.reduce((s, r) => s + r.games_played, 0);
    const baseline = totalGames ? rows.reduce((s, r) => s + r.wins, 0) / totalGames : 0.5;
    // Misma ponderación por muestra que el recomendador (ver recommendPick.ts).
    const scored = rows
      .filter((r) => r.games_played >= w.minMatchupGames)
      .map((r) => {
        const wr = r.wins / r.games_played;
        const shrink = r.games_played / (r.games_played + w.matchupPriorGames);
        return { heroId: r.hero_id, name: c.index.nameOf(r.hero_id), games: r.games_played, winrate: wr, advantage: (wr - baseline) * shrink };
      })
      .sort((a, b) => b.advantage - a.advantage);
    if (totalGames < w.lowSample.heroGames) {
      mc.warnings.add(`Los matchups de OpenDota salen de partidas de alto nivel y aquí solo hay ${totalGames} partidas: la muestra por enfrentamiento es chica.`);
    }
    return {
      data: {
        hero: h,
        baselineWinrate: baseline,
        best: scored.slice(0, limit),
        worst: scored.slice(-limit).reverse(),
        consideredMatchups: scored.length,
      },
      meta: this.meta(state, mc, null),
    };
  }

  async recommendPick(args: {
    allies?: string[];
    enemies?: string[];
    position?: number;
    /** Posiciones que tu equipo aún no tiene cubiertas (se usan si no hay `position`). */
    openPositions?: number[];
    myPool?: string[];
    limit?: number;
  }) {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const allies = this.resolveMany(c.index, args.allies);
    const enemies = this.resolveMany(c.index, args.enemies);
    const pool = this.resolveMany(c.index, args.myPool ?? this.opts.pool);
    if (allies.length > 4) throw new DotaCoachError("Tu equipo ya tiene 5 héroes: no queda pick que recomendar.");
    if (enemies.length > 5) throw new DotaCoachError("El equipo enemigo no puede tener más de 5 héroes.");
    if (args.position !== undefined && (args.position < 1 || args.position > 5)) throw new DotaCoachError("La posición debe ser un número del 1 al 5.");
    const openPositions = [...new Set(args.openPositions ?? [])];
    if (openPositions.some((p) => !Number.isInteger(p) || p < 1 || p > 5)) throw new DotaCoachError("Las posiciones libres deben ser números del 1 al 5.");
    const clash = allies.find((a) => enemies.some((e) => e.id === a.id));
    if (clash) throw new DotaCoachError(`${clash.name} no puede estar en los dos equipos.`);

    const rows = await this.heroStatsRows(state.patch, mc);
    const stats = new Map(rows.map((r) => [r.id, { winrate: r.pub_pick ? r.pub_win / r.pub_pick : 0.5, games: r.pub_pick }]));
    const enemyMatchups = new Map<number, MatchupRow[]>();
    for (const e of enemies) enemyMatchups.set(e.id, await this.matchups(e.id, state.patch, mc));
    const allySynergy = await this.allySynergy(allies.map((h) => h.id), state.patch, mc);
    const usesPositions = !!args.position || (openPositions.length > 0 && openPositions.length < 5);
    const positionShares = usesPositions ? await this.positionShares(state.patch, mc) : undefined;

    const recs: Recommendation[] = recommendPick({
      profiles: c.profiles,
      stats,
      enemyMatchups,
      allies: allies.map((h) => h.id),
      enemies: enemies.map((h) => h.id),
      position: args.position,
      openPositions: args.position ? undefined : openPositions,
      positionShares,
      allySynergy,
      pool: pool.map((h) => h.id),
      weights: this.weights,
      limit: args.limit ?? 5,
    });
    if (recs.some((r) => r.lowSample)) {
      mc.warnings.add("Algunos matchups tienen pocas partidas: esa parte del puntaje pesa menos (se pondera por muestra).");
    }
    if (!enemies.length) mc.warnings.add("Sin enemigos elegidos, la recomendación se basa solo en tu equipo, tu pool y el meta.");
    const sample = [...enemyMatchups.values()].reduce((s, rs) => s + rs.reduce((a, r) => a + r.games_played, 0), 0);
    return {
      data: { allies: allies.map((h) => h.name), enemies: enemies.map((h) => h.name), position: args.position ?? null, openPositions, recommendations: recs },
      meta: this.meta(state, mc, enemies.length ? sample : null),
    };
  }

  /**
   * Modo rondas (draft 2-2-1): recomienda la mejor pareja (o el last pick) para las
   * posiciones que tu equipo va a pickear en esta ronda. Ver recommender/rounds.ts.
   */
  async recommendRound(args: {
    allies?: string[];
    enemies?: string[];
    positions: number[];
    myPool?: string[];
    round?: Round;
    limit?: number;
  }): Promise<WithMeta<RoundResult & { allies: string[]; enemies: string[] }>> {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const allies = this.resolveMany(c.index, args.allies);
    const enemies = this.resolveMany(c.index, args.enemies);
    const pool = this.resolveMany(c.index, args.myPool ?? this.opts.pool);
    const round = args.round ?? roundFromAllies(allies.length);
    const free = 5 - allies.length;
    const expected = args.round ? Math.min(ROUND_PICKS[round], free) : picksLeftInRound(allies.length);
    const positions = [...new Set(args.positions)];
    if (free <= 0) throw new DotaCoachError("Tu equipo ya tiene 5 héroes.");
    if (positions.some((p) => !Number.isInteger(p) || p < 1 || p > 5)) throw new DotaCoachError("Las posiciones deben ser números del 1 al 5.");
    if (positions.length !== expected) {
      throw new DotaCoachError(
        `En la ronda ${round} tu equipo elige ${expected} héroe${expected > 1 ? "s" : ""}: indica ${expected} posición${expected > 1 ? "es distintas" : ""}.`,
      );
    }
    const clash = allies.find((a) => enemies.some((e) => e.id === a.id));
    if (clash) throw new DotaCoachError(`${clash.name} no puede estar en los dos equipos.`);

    const rows = await this.heroStatsRows(state.patch, mc);
    const stats = new Map(rows.map((r) => [r.id, { winrate: r.pub_pick ? r.pub_win / r.pub_pick : 0.5, games: r.pub_pick }]));
    const enemyMatchups = new Map<number, MatchupRow[]>();
    for (const e of enemies) enemyMatchups.set(e.id, await this.matchups(e.id, state.patch, mc));
    const positionShares = await this.positionShares(state.patch, mc);
    const allySynergy = await this.allySynergy(allies.map((h) => h.id), state.patch, mc);

    // Seguridad: hace falta la vulnerabilidad de cada candidato (sus propios matchups).
    let safety: Map<number, Vulnerability> | undefined;
    if (this.weights.rounds[String(round) as "1" | "2" | "3"].safety > 0) {
      if (this.vulnCache?.patch !== state.patch) this.vulnCache = { patch: state.patch, map: new Map() };
      const taken = new Set([...allies, ...enemies].map((h) => h.id));
      const candidates = c.profiles.filter(
        (p) => !taken.has(p.hero.id) && positions.some((pos) => positionFit(p.hero, pos, positionShares, this.weights) > 0),
      );
      const missing = candidates.filter((p) => !this.vulnCache!.map.has(p.hero.id));
      if (missing.length > 30 && !this.opts.openDotaApiKey) {
        mc.warnings.add(`Descargando los matchups de ${missing.length} héroes para medir su seguridad; sin API key de OpenDota puede tardar un par de minutos (solo la primera vez del día).`);
      }
      for (const p of missing) {
        const mrows = await this.matchups(p.hero.id, state.patch, mc);
        this.vulnCache.map.set(p.hero.id, vulnerability(mrows, this.weights, (id) => c.index.nameOf(id)));
      }
      safety = new Map();
      for (const p of candidates) {
        const v = this.vulnCache.map.get(p.hero.id);
        if (v) safety.set(p.hero.id, v);
      }
    }

    const result = recommendRound({
      profiles: c.profiles,
      stats,
      enemyMatchups,
      allies: allies.map((h) => h.id),
      enemies: enemies.map((h) => h.id),
      pool: pool.map((h) => h.id),
      weights: this.weights,
      positions,
      round,
      safety,
      positionShares,
      allySynergy,
      limit: args.limit ?? 5,
    });
    if (round < 3 && enemies.length === 0) mc.warnings.add("Aún no hay picks rivales revelados: la recomendación prioriza héroes seguros y fuertes en el meta.");
    const sample = [...enemyMatchups.values()].reduce((s, rs) => s + rs.reduce((a, r) => a + r.games_played, 0), 0);
    return {
      data: { ...result, allies: allies.map((h) => h.name), enemies: enemies.map((h) => h.name) },
      meta: this.meta(state, mc, enemies.length ? sample : null),
    };
  }

  async analyzeDraft(args: { allies?: string[]; enemies?: string[] }): Promise<WithMeta<DraftAnalysis>> {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const allies = this.resolveMany(c.index, args.allies);
    const enemies = this.resolveMany(c.index, args.enemies);
    if (!allies.length && !enemies.length) throw new DotaCoachError("Indica al menos un héroe aliado o enemigo.");
    const curves = new Map<number, PowerCurve>();
    for (const h of [...allies, ...enemies]) {
      curves.set(h.id, powerCurve(await this.durations(h.id, state.patch, mc), this.weights.powerCurve));
    }
    const result = analyzeDraft(
      allies.map((h) => this.profileOf(c, h.id)),
      enemies.map((h) => this.profileOf(c, h.id)),
      curves,
      this.weights,
    );
    const games = [...curves.values()].reduce((s, cv) => s + cv.games, 0);
    return { data: result, meta: this.meta(state, mc, games || null) };
  }

  async suggestBuild(args: { hero: string; enemies?: string[]; position?: number }): Promise<WithMeta<BuildSuggestion & { hero: HeroInfo }>> {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const hero = c.index.resolve(args.hero);
    const enemies = this.resolveMany(c.index, args.enemies);
    const popularity = await this.itemPopularity(hero.id, state.patch, mc);
    const build = suggestBuild({
      hero: this.profileOf(c, hero.id),
      popularity,
      items: c.items,
      itemIds: c.itemIds,
      enemies: enemies.map((e) => this.profileOf(c, e.id)),
      position: args.position,
      weights: this.weights,
      unavailable: await this.removedItems(state.patch, mc),
    });
    mc.warnings.add("Los ítems por fase salen de partidas de alto nivel registradas por OpenDota.");
    return { data: { ...build, hero }, meta: this.meta(state, mc, build.sampleSize) };
  }

  private removed: { patch: string; keys: Set<string> } | null = null;

  /**
   * Ítems eliminados del juego (claves de dotaconstants), según las notas de parche de
   * Valve desde 2023. Los cambios de cada parche se guardan para siempre (las notas de un
   * parche viejo no cambian); la primera vez son unas 30 peticiones a dota2.com.
   * Si falla, se sigue sin filtrar y se avisa.
   */
  private async removedItems(patch: string, mc: MetaCollector): Promise<Set<string>> {
    if (this.removed?.patch === patch) return this.removed.keys;
    const c = await this.loadConstants(patch, mc);
    try {
      const list = await this.get("valve:patchlist", patch, TTL.notes, () => this.valve.list(), "la lista de parches", mc);
      const since = Date.UTC(2023, 0, 1) / 1000;
      const versions = list.filter((p) => p.patch_timestamp >= since).sort((a, b) => a.patch_timestamp - b.patch_timestamp);
      const changes: ItemChanges[] = [];
      for (const v of versions) {
        const current = v.patch_number === patch;
        changes.push(
          await this.get(
            `valve:itemChanges:${v.patch_number}`,
            ANY_PATCH,
            current ? TTL.notes : Number.POSITIVE_INFINITY,
            async () => itemChanges(await this.valve.notes(v.patch_number, "english")),
            `las notas del parche ${v.patch_number}`,
            mc,
          ),
        );
      }
      const keys = new Set([...removedItemIds(changes)].map((id) => c.itemIds[String(id)]).filter((k): k is string => !!k));
      this.removed = { patch, keys };
      return keys;
    } catch {
      mc.warnings.add("No se pudo revisar qué ítems se eliminaron en los últimos parches: alguna sugerencia podría ser un ítem que ya no existe.");
      return new Set();
    }
  }

  /** Nombres de los ítems eliminados del juego (para avisarle a la IA). */
  async removedItemNames(): Promise<string[]> {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    return [...(await this.removedItems(state.patch, mc))].map((k) => c.items[k]?.dname ?? k).sort();
  }

  /**
   * Plan de ítems para el panel en vivo: la build del héroe contra el draft rival y el
   * precio y componentes de cada ítem, para calcular con nextItems() qué comprar según tu
   * oro e inventario (sin volver a pedir nada en cada actualización del juego).
   */
  async liveItemPlan(args: { hero: string; enemies?: string[]; position?: number }): Promise<WithMeta<LiveItemPlan>> {
    const { data: build, meta } = await this.suggestBuild(args);
    const c = this.constants!;
    const parts: ItemParts = {};
    for (const [key, it] of Object.entries(c.items)) {
      parts[key] = { name: it.dname, cost: it.cost ?? null, components: it.components ?? [], img: it.img ? STEAM_CDN + it.img.split("?")[0] : undefined };
    }
    return { data: { build, parts }, meta };
  }

  async reviewMatch(args: { matchId: number; accountId?: number; hero?: string }) {
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const match = await this.get<MatchDetail>(
      `od:match:${args.matchId}`,
      ANY_PATCH,
      TTL.match,
      () => this.provider.getMatch(args.matchId),
      `la partida ${args.matchId}`,
      mc,
      // Solo se guarda para siempre si ya está parseada; si no, se volverá a pedir.
      { shouldStore: isParsed },
    );
    const accountId = args.accountId ?? this.opts.accountId;
    const heroId = args.hero ? c.index.resolve(args.hero).id : undefined;
    const player = pickPlayer(match, { accountId, heroId });
    if (!player) {
      const list = match.players
        .map((p) => `${c.index.nameOf(p.hero_id)}${p.personaname ? ` (${p.personaname})` : ""}`)
        .join(", ");
      throw new DotaCoachError(
        (accountId || heroId ? "No encontré a ese jugador en la partida. " : "No sé qué jugador revisar: configura DOTA_ACCOUNT_ID o indica el héroe. ") +
          `Jugadores: ${list}.`,
      );
    }
    if (!isParsed(match)) {
      if (this.provider.requestParse) {
        try {
          await this.provider.requestParse(args.matchId);
          mc.warnings.add("La partida no está parseada: pedí a OpenDota que la analice. Vuelve a consultar en unos minutos para ver wards, timings y last hits al minuto 10.");
        } catch {
          mc.warnings.add("La partida no está parseada y no se pudo pedir el análisis. Pídelo en opendota.com para ver wards y timings.");
        }
      }
    }
    const review: MatchReview = reviewMatch(match, player, c.index, c.items);
    return { data: review, meta: this.meta(state, mc, null) };
  }

  async getRecentMatches(accountId?: number): Promise<WithMeta<(RecentMatch & { hero: string; won: boolean })[]>> {
    const id = accountId ?? this.opts.accountId;
    if (!id) throw new DotaCoachError("Falta tu Steam account ID (DOTA_ACCOUNT_ID).");
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const c = await this.loadConstants(state.patch, mc);
    const rows = await this.get<RecentMatch[]>(`od:recent:${id}`, ANY_PATCH, TTL.recent, () => this.provider.getRecentMatches(id), "tus partidas recientes", mc);
    return {
      data: rows.map((r) => ({ ...r, hero: c.index.nameOf(r.hero_id), won: r.player_slot < 128 === r.radiant_win })),
      meta: this.meta(state, mc, null),
    };
  }

  /**
   * Precarga en segundo plano los datos que usa el draft (matchups y winrate por duración)
   * de los héroes que aparecieron en tus últimas partidas (los 10 de cada una). Así el
   * cálculo de picks no tiene que descargarlos en pleno draft. El resto de héroes se
   * descarga y queda en caché la primera vez que se usa.
   *
   * Pide los datos de a uno: como el cliente HTTP atiende en orden, una consulta del
   * usuario solo espera a la petición en curso, no a toda la precarga.
   * Se puede cancelar con `signal`. Los errores de un héroe no frenan al resto.
   */
  async prefetchRecentHeroes(opts: { matches?: number; signal?: AbortSignal } = {}): Promise<{ heroes: number; failed: number }> {
    const id = this.opts.accountId;
    if (!id) return { heroes: 0, failed: 0 };
    const aborted = () => opts.signal?.aborted === true;
    const mc = new MetaCollector();
    const state = await this.start(mc);
    await this.loadConstants(state.patch, mc);
    await this.heroStatsRows(state.patch, mc);
    if (this.stratz) await this.positionShares(state.patch, mc);
    // Ítems eliminados (la primera vez son unas 30 notas de parche): así la build y el panel
    // en vivo no tienen que esperarlas.
    await this.removedItems(state.patch, mc);

    const recent = await this.get<RecentMatch[]>(`od:recent:${id}`, ANY_PATCH, TTL.recent, () => this.provider.getRecentMatches(id), "tus partidas recientes", mc);
    const heroIds = new Set<number>();
    for (const m of recent.slice(0, opts.matches ?? 5)) {
      if (aborted()) return { heroes: 0, failed: 0 };
      heroIds.add(m.hero_id);
      try {
        // Solo guardamos los héroes de la partida (la partida completa pesa ~250 KB).
        const ids = await this.get<number[]>(
          `od:matchHeroes:${m.match_id}`,
          ANY_PATCH,
          TTL.match,
          async () => (await this.provider.getMatch(m.match_id)).players.map((p) => p.hero_id),
          `los héroes de la partida ${m.match_id}`,
          mc,
        );
        for (const h of ids) heroIds.add(h);
      } catch {
        // Sin el detalle de la partida, al menos queda tu héroe.
      }
    }

    let failed = 0;
    for (const heroId of heroIds) {
      if (aborted()) break;
      try {
        await this.matchups(heroId, state.patch, mc);
        await this.durations(heroId, state.patch, mc);
        // Sinergia (solo con token): sirve cuando ese héroe sea tu aliado.
        if (this.stratz) await this.allySynergy([heroId], state.patch, mc);
      } catch {
        failed++;
      }
    }
    return { heroes: heroIds.size, failed };
  }

  /** Perfil del jugador (nombre, avatar y medalla) para "Mis partidas". */
  async getPlayer(accountId?: number) {
    const id = accountId ?? this.opts.accountId;
    if (!id) throw new DotaCoachError("Falta tu Steam account ID (configúralo en Ajustes o en DOTA_ACCOUNT_ID).");
    const mc = new MetaCollector();
    const state = await this.start(mc);
    const p = await this.get<PlayerProfile>(`od:player:${id}`, ANY_PATCH, TTL.player, () => this.provider.getPlayer(id), "tu perfil", mc);
    if (!p.profile) {
      throw new DotaCoachError(
        `OpenDota no tiene datos de la cuenta ${id}. Revisa el número y que tu perfil de Dota tenga activado "Exponer datos públicos de partidas".`,
      );
    }
    return {
      data: {
        accountId: id,
        name: p.profile.personaname ?? `Jugador ${id}`,
        avatar: p.profile.avatarfull ?? p.profile.avatarmedium ?? null,
        rank: rankName(p.rank_tier, p.leaderboard_rank),
      },
      meta: this.meta(state, mc, null),
    };
  }

  /** Fuerza la actualización: revisa el parche, borra la caché del parche y precarga lo básico. */
  async refreshData() {
    const state = await this.patches.ensureCurrent(true);
    const cleared = await this.opts.storage.clear();
    this.constants = null;
    this.vulnCache = null;
    const mc = new MetaCollector();
    if (state.warning) mc.warnings.add(state.warning);
    const c = await this.loadConstants(state.patch, mc);
    const rows = await this.heroStatsRows(state.patch, mc);
    return {
      data: { patch: state.patch, patchChanged: state.changed, clearedEntries: cleared, heroes: c.profiles.length, heroStatsRows: rows.length },
      meta: this.meta(state, mc, null),
    };
  }
}

/** Perfil de daño de cada héroe (clave interna → proporciones). */
export function computeDamageProfiles(
  heroes: ConstHero[],
  abilities: Record<string, ConstAbility>,
  heroAbilities: Record<string, { abilities: string[] }>,
): Record<string, DamageProfile> {
  const index = new HeroIndex(heroes, {});
  const out: Record<string, DamageProfile> = {};
  for (const h of index.all()) {
    const keys = (heroAbilities[`npc_dota_hero_${h.key}`]?.abilities ?? []).filter((k) => k !== "generic_hidden");
    out[h.key] = damageProfile(h, keys, abilities);
  }
  return out;
}
