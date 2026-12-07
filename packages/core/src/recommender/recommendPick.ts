import type { SynergyRow } from "../api/stratz";
import type { MatchupRow } from "../api/types";
import { DRAFT_FUNCTIONS, FUNCTION_LABELS, positionFit, type DraftFunction, type HeroProfile, type PositionShares } from "./roles";
import type { Weights } from "./weights";

/**
 * RECOMENDADOR DE PICKS — versión 1
 * =================================
 *
 * Para cada héroe disponible (no elegido por nadie y compatible con la posición) se calcula:
 *
 *   puntaje = w.matchup       · matchup        (ventaja contra los enemigos)
 *           + w.coverage      · cobertura      (funciones que le faltan a mi equipo)
 *           + w.damageBalance · equilibrio     (tipo de daño que le falta a mi equipo)
 *           + w.pool          · pool           (1 si está en mi pool)
 *           + w.meta          · meta           (winrate general del héroe en el parche)
 *           + w.synergy       · sinergia       (qué tan bien combina con tus aliados, STRATZ)
 *
 * Los pesos están en weights.json. Cada componente se escala a [-1, 1] o [0, 1]:
 *
 * 1) MATCHUP. En vez de pedir los matchups de los ~125 candidatos, pedimos los de cada
 *    ENEMIGO (máximo 5 peticiones): la fila "enemigo vs candidato" dice cuántas veces
 *    ganó el enemigo. La ventaja del candidato contra ese enemigo es:
 *        ventaja = winrate_base_del_enemigo − winrate_del_enemigo_contra_candidato
 *    (el winrate base es el promedio del enemigo en todos sus matchups, de la misma
 *    muestra, para comparar peras con peras).
 *    Ponderación por muestra: con pocas partidas el número es ruido, así que se
 *    "encoge" hacia 0:  ventaja · n / (n + matchupPriorGames).
 *    Se promedia entre todos los enemigos (sin datos = 0), se pasa a puntos porcentuales y se divide por
 *    matchupScalePP (5 pp de ventaja media ⇒ 1.0).
 *
 * 2) COBERTURA. Por cada función (iniciación, control, daño físico/mágico, aguante,
 *    push, waveclear) se mira cuánto le falta a mi equipo para llegar a
 *    coverageThreshold. Se suma lo que el candidato tapa de cada falta, multiplicado
 *    por la importancia de esa función (functionImportance: el push importa menos que
 *    la iniciación), y se divide por coverageScale (tapar ~3 funciones importantes ⇒ 1.0).
 *    Así, si al equipo solo le falta algo menor, este término deja de dominar.
 *
 * 3) EQUILIBRIO DE DAÑO. Si mi equipo va cargado a un tipo de daño, premia a
 *    candidatos que aportan el otro (y penaliza a los que cargan aún más el mismo).
 *
 * 4) POOL. 1 si el héroe está en mi pool, 0 si no.
 *
 * 5) META. (winrate − 50%) / metaScalePP, limitado a [-1, 1]. Desempata a favor de
 *    héroes fuertes en el parche.
 *
 * 6) SINERGIA (opcional, con token de STRATZ). Para cada aliado, STRATZ da cuántos puntos
 *    porcentuales más (o menos) gana el candidato jugando con él de lo esperado por el
 *    winrate de cada uno. Se encoge según la muestra (n / (n + synergyPriorGames)), se
 *    promedia entre los aliados (sin datos = 0) y se divide por synergyScalePP.
 *
 * POSICIÓN. Con `position` solo entran héroes que encajan en ella. Sin `position` pero con
 * `openPositions` (las que tu equipo aún no cubre), entran los que encajan en alguna, y
 * cada recomendación indica la posición libre en la que mejor encaja.
 *
 * Sin token de STRATZ, la sinergia vale 0 para todos.
 */

export interface RecommendInput {
  profiles: HeroProfile[];
  /** heroId → winrate general y partidas jugadas en el parche. */
  stats: Map<number, { winrate: number; games: number }>;
  /** enemyId → filas de matchups de ese enemigo. */
  enemyMatchups: Map<number, MatchupRow[]>;
  allies: number[];
  enemies: number[];
  position?: number;
  /**
   * Posiciones que tu equipo aún no tiene cubiertas. Si no se indica `position`, solo entran
   * héroes que encajan en alguna de ellas, y cada recomendación dice en cuál encaja mejor.
   */
  openPositions?: number[];
  pool?: number[];
  weights: Weights;
  limit?: number;
  /**
   * Opcional (modo rondas): qué tan "counteable" es cada héroe. Ver rounds.ts.
   * Solo se usa si el peso `safety` es mayor que 0.
   */
  safety?: Map<number, Vulnerability>;
  /** Pesos que reemplazan a los de `weights.score` (el modo rondas los cambia por ronda). */
  scoreWeights?: Partial<ScoreWeights>;
  /** Opcional: allyId → sinergia de ese aliado con cada héroe (STRATZ). Sin esto, la sinergia es 0. */
  allySynergy?: Map<number, SynergyRow[]>;
  /** Opcional: cuánto se juega cada héroe en cada posición (STRATZ). Sin esto, se usan los roles. */
  positionShares?: PositionShares;
}

export type ScoreWeights = Weights["score"] & { safety: number };

/** Sinergia ponderada por muestra (fracción, 0.03 = 3 pp) de `candidateId` con el dueño de `allyRows`. */
export function synergyWith(
  allyRows: SynergyRow[],
  candidateId: number,
  w: Pick<Weights, "synergyPriorGames">,
): { synergy: number; games: number } | null {
  const row = allyRows.find((r) => r.withId === candidateId);
  if (!row || row.matchCount === 0) return null;
  const shrink = row.matchCount / (row.matchCount + w.synergyPriorGames);
  return { synergy: (row.synergy / 100) * shrink, games: row.matchCount };
}

/** Vulnerabilidad de un héroe: media de sus peores matchups (negativa) y quiénes son sus counters. */
export interface Vulnerability {
  value: number;
  worst: { heroId: number; name: string; advantage: number }[];
}

export interface MatchupDetail {
  enemyId: number;
  enemyName: string;
  /** Ventaja ya ponderada por muestra (fracción, 0.03 = 3 pp). */
  advantage: number;
  games: number;
}

export interface Recommendation {
  heroId: number;
  name: string;
  score: number;
  /** Posición en la que se recomienda (la pedida, o la libre en la que mejor encaja). */
  position?: number;
  breakdown: { matchup: number; coverage: number; damageBalance: number; pool: number; meta: number; safety: number; synergy: number };
  /** Aliados con los que combina bien o mal (sinergia ya ponderada por muestra, en fracción). */
  synergies: { allyId: number; allyName: string; synergy: number; games: number }[];
  covers: DraftFunction[];
  matchups: MatchupDetail[];
  matchupGames: number;
  lowSample: boolean;
  reasons: string[];
}

const clamp = (x: number, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));

/** Ventaja ponderada de `candidateId` contra el enemigo dueño de `enemyRows`. */
export function matchupAdvantage(
  enemyRows: MatchupRow[],
  candidateId: number,
  w: Pick<Weights, "matchupPriorGames">,
): { advantage: number; games: number } | null {
  const row = enemyRows.find((r) => r.hero_id === candidateId);
  if (!row || row.games_played === 0) return null;
  let games = 0,
    wins = 0;
  for (const r of enemyRows) {
    games += r.games_played;
    wins += r.wins;
  }
  const baseline = games ? wins / games : 0.5;
  const raw = baseline - row.wins / row.games_played;
  const shrink = row.games_played / (row.games_played + w.matchupPriorGames);
  return { advantage: raw * shrink, games: row.games_played };
}

export function teamTotals(team: HeroProfile[]): Record<DraftFunction, number> {
  const t = Object.fromEntries(DRAFT_FUNCTIONS.map((f) => [f, 0])) as Record<DraftFunction, number>;
  for (const p of team) for (const f of DRAFT_FUNCTIONS) t[f] += p.functions[f];
  return t;
}

export function recommendPick(input: RecommendInput): Recommendation[] {
  const { weights: w } = input;
  const byId = new Map(input.profiles.map((p) => [p.hero.id, p]));
  const taken = new Set([...input.allies, ...input.enemies]);
  const pool = new Set(input.pool ?? []);
  const allies = input.allies.map((id) => byId.get(id)).filter((p): p is HeroProfile => !!p);

  // Lo que le falta a mi equipo en cada función.
  const totals = teamTotals(allies);
  const need = Object.fromEntries(
    DRAFT_FUNCTIONS.map((f) => [f, Math.max(0, w.coverageThreshold - totals[f])]),
  ) as Record<DraftFunction, number>;

  // Desbalance de daño del equipo: >0 = cargado a físico, <0 = cargado a mágico.
  const P = totals.physical,
    M = totals.magical;
  const imbalance = allies.length && P + M > 0 ? (P - M) / (P + M) : 0;

  // Pesos efectivos y mediana de vulnerabilidad (para medir la seguridad en relación al resto).
  const s: ScoreWeights = { ...w.score, safety: 0, ...input.scoreWeights };
  const vulnValues = [...(input.safety?.values() ?? [])].map((v) => v.value).sort((a, b) => a - b);
  const medianVuln = vulnValues.length ? vulnValues[Math.floor(vulnValues.length / 2)]! : 0;

  const results: Recommendation[] = [];
  for (const cand of input.profiles) {
    const id = cand.hero.id;
    if (taken.has(id)) continue;
    const { fit, position } = bestFit(cand.hero, input, w);
    if (fit === 0) continue;

    // 1) Matchup
    const matchups: MatchupDetail[] = [];
    for (const enemyId of input.enemies) {
      const rows = input.enemyMatchups.get(enemyId);
      const adv = rows && matchupAdvantage(rows, id, w);
      if (adv && adv.games >= w.minMatchupGames) {
        const enemyName = byId.get(enemyId)?.hero.name ?? `Héroe #${enemyId}`;
        matchups.push({ enemyId, enemyName, ...adv });
      }
    }
    // Se promedia sobre TODOS los enemigos: un enemigo sin datos suficientes cuenta como 0,
    // así un único matchup con pocas partidas no infla el puntaje.
    const meanAdv = input.enemies.length ? matchups.reduce((s, m) => s + m.advantage, 0) / input.enemies.length : 0;
    const matchup = clamp((meanAdv * 100) / w.matchupScalePP);
    const matchupGames = matchups.reduce((s, m) => s + m.games, 0);

    // 2) Cobertura
    const covers: DraftFunction[] = [];
    let covered = 0;
    for (const f of DRAFT_FUNCTIONS) {
      const c = Math.min(need[f], cand.functions[f]);
      covered += c * w.functionImportance[f];
      if (c >= 0.5) covers.push(f);
    }
    const coverage = clamp(covered / w.coverageScale, 0, 1);

    // 3) Equilibrio de daño
    const minority = imbalance > 0 ? cand.functions.magical : cand.functions.physical;
    const damageBalance = Math.abs(imbalance) * clamp((minority - 0.5) * 2);

    // 4) Pool y 5) meta
    const inPool = pool.has(id) ? 1 : 0;
    const st = input.stats.get(id);
    const meta = st ? clamp(((st.winrate - 0.5) * 100) / w.metaScalePP) : 0;

    // 6) Sinergia con los aliados
    const synergies: Recommendation["synergies"] = [];
    for (const allyId of input.allies) {
      const rows = input.allySynergy?.get(allyId);
      const syn = rows && synergyWith(rows, id, w);
      if (syn) synergies.push({ allyId, allyName: byId.get(allyId)?.hero.name ?? `Héroe #${allyId}`, ...syn });
    }
    const meanSyn = input.allies.length ? synergies.reduce((a, x) => a + x.synergy, 0) / input.allies.length : 0;
    const synergy = clamp((meanSyn * 100) / w.synergyScalePP);

    // 7) Seguridad (modo rondas): menos vulnerable que la mediana ⇒ positivo.
    const vuln = s.safety > 0 ? input.safety?.get(id) : undefined;
    const safety = vuln ? clamp(((vuln.value - medianVuln) * 100) / w.safetyScalePP) : 0;

    const score =
      (s.matchup * matchup +
        s.coverage * coverage +
        s.damageBalance * damageBalance +
        s.pool * inPool +
        s.meta * meta +
        s.synergy * synergy +
        s.safety * safety) *
      // Encaje con la posición: los que encajan a medias pierden un poco.
      (fit < 1 && fit > 0 ? 0.9 : 1);

    const lowSample =
      input.enemies.length > 0 && matchupGames < w.lowSample.matchupGames * Math.max(1, matchups.length);

    results.push({
      heroId: id,
      name: cand.hero.name,
      score: Math.round(score * 100) / 100,
      position,
      breakdown: { matchup, coverage, damageBalance, pool: inPool, meta, safety, synergy },
      synergies,
      covers,
      matchups,
      matchupGames,
      lowSample,
      reasons: [
        ...explain(matchups, covers, imbalance, damageBalance, inPool, st?.winrate),
        ...explainSynergy(synergies),
        ...explainSafety(safety, vuln),
      ],
    });
  }

  return results.sort((a, b) => b.score - a.score).slice(0, input.limit ?? 5);
}

/** Encaje del héroe con la posición pedida o, si no hay, con la mejor de las posiciones libres. */
function bestFit(hero: HeroProfile["hero"], input: RecommendInput, w: Weights): { fit: number; position?: number } {
  if (input.position) return { fit: positionFit(hero, input.position, input.positionShares, w), position: input.position };
  const open = input.openPositions?.filter((p) => p >= 1 && p <= 5);
  if (!open?.length) return { fit: 1 };
  let best: { fit: number; position?: number } = { fit: 0 };
  for (const p of open) {
    const fit = positionFit(hero, p, input.positionShares, w);
    if (fit > best.fit) best = { fit, position: p };
  }
  return best;
}

function explainSynergy(synergies: Recommendation["synergies"]): string[] {
  const sorted = [...synergies].sort((a, b) => b.synergy - a.synergy);
  const good = sorted.filter((x) => x.synergy >= 0.01).slice(0, 2);
  const bad = sorted.filter((x) => x.synergy <= -0.015).slice(-1);
  return [
    ...good.map((x) => `Combina bien con ${x.allyName} (${pp(x.synergy)} juntos)`),
    ...bad.map((x) => `Ojo: combina mal con ${x.allyName} (${pp(x.synergy)} juntos)`),
  ];
}

function explainSafety(safety: number, vuln?: Vulnerability): string[] {
  if (!vuln) return [];
  const counters = vuln.worst.slice(0, 3).map((c) => c.name).join(", ");
  if (safety >= 0.4) return [`Difícil de counterear (sus peores matchups promedian ${pp(vuln.value)})`];
  if (safety <= -0.4) return [`Ojo: tiene counters claros (${counters}); mejor dejarlo para más adelante`];
  return [];
}

/** Lo que le falta al equipo en cada función, según sus héroes actuales. */
export function teamNeed(allies: HeroProfile[], w: Weights): Record<DraftFunction, number> {
  const totals = teamTotals(allies);
  return Object.fromEntries(DRAFT_FUNCTIONS.map((f) => [f, Math.max(0, w.coverageThreshold - totals[f])])) as Record<
    DraftFunction,
    number
  >;
}

/** Cobertura conjunta de varios héroes sobre lo que le falta al equipo (ponderada por importancia). */
export function jointCoverage(
  need: Record<DraftFunction, number>,
  heroes: HeroProfile[],
  w: Weights,
): { covered: number; covers: DraftFunction[] } {
  let covered = 0;
  const covers: DraftFunction[] = [];
  for (const f of DRAFT_FUNCTIONS) {
    const c = Math.min(need[f], heroes.reduce((sum, h) => sum + h.functions[f], 0));
    covered += c * w.functionImportance[f];
    if (c >= 0.5) covers.push(f);
  }
  return { covered, covers };
}

function pp(x: number): string {
  const v = Math.round(x * 1000) / 10;
  return `${v > 0 ? "+" : ""}${v} pp`;
}

function explain(
  matchups: MatchupDetail[],
  covers: DraftFunction[],
  imbalance: number,
  damageBalance: number,
  inPool: number,
  winrate?: number,
): string[] {
  const reasons: string[] = [];
  const sorted = [...matchups].sort((a, b) => b.advantage - a.advantage);
  const good = sorted.filter((m) => m.advantage > 0.005).slice(0, 2);
  const bad = sorted.filter((m) => m.advantage < -0.01).slice(-1);
  for (const m of good) reasons.push(`Bueno contra ${m.enemyName} (${pp(m.advantage)}, ${m.games} partidas)`);
  for (const m of bad) reasons.push(`Ojo: sufre contra ${m.enemyName} (${pp(m.advantage)}, ${m.games} partidas)`);
  if (covers.length) reasons.push(`Cubre lo que le falta a tu equipo: ${covers.map((f) => FUNCTION_LABELS[f]).join(", ")}`);
  if (damageBalance > 0.15)
    reasons.push(imbalance > 0 ? "Aporta daño mágico (tu equipo va cargado a físico)" : "Aporta daño físico (tu equipo va cargado a mágico)");
  if (inPool) reasons.push("Está en tu pool");
  if (winrate !== undefined && winrate >= 0.52) reasons.push(`Fuerte en el parche (${(winrate * 100).toFixed(1)}% de winrate)`);
  return reasons;
}
