import type { ConstItem, MatchDetail, MatchPlayer } from "./api/types";
import type { HeroIndex } from "./heroes";

/**
 * Revisión post-partida de un jugador: números clave y 3 puntos concretos a mejorar.
 *
 * Cada regla de mejora devuelve una "gravedad" (0..1); se eligen las 3 más graves.
 * Varias métricas (wards, timings, last hits por minuto) solo existen si OpenDota
 * parseó la repetición; si no, se avisa y se pide el parseo.
 */
export interface ItemTiming {
  key: string;
  name: string;
  img?: string;
  /** Segundos desde el inicio (minuto 0). */
  time: number;
}

export interface MatchReview {
  matchId: number;
  hero: string;
  heroId: number;
  won: boolean;
  durationSec: number;
  role: "core" | "support";
  kda: { kills: number; deaths: number; assists: number };
  gpm: number;
  xpm: number;
  lastHits: number;
  denies: number;
  lastHitsAt10: number | null;
  heroDamage: number | null;
  towerDamage: number | null;
  wards: { observers: number | null; sentries: number | null };
  teamfightParticipation: number | null;
  benchmarks: Record<string, number>;
  itemTimings: ItemTiming[];
  improvements: string[];
  parsed: boolean;
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function isParsed(m: MatchDetail): boolean {
  return m.players.some((p) => Array.isArray(p.purchase_log));
}

/** Elige el jugador a revisar: por account_id, o por héroe si se indica. */
export function pickPlayer(
  m: MatchDetail,
  opts: { accountId?: number; heroId?: number },
): MatchPlayer | undefined {
  if (opts.heroId) return m.players.find((p) => p.hero_id === opts.heroId);
  if (opts.accountId) return m.players.find((p) => Number(p.account_id) === opts.accountId);
  return undefined;
}

/** core = top 3 en GPM de su equipo; support = los otros 2. */
function roleOf(m: MatchDetail, p: MatchPlayer): "core" | "support" {
  const team = m.players.filter((x) => x.isRadiant === p.isRadiant).sort((a, b) => b.gold_per_min - a.gold_per_min);
  return team.indexOf(p) < 3 ? "core" : "support";
}

export function reviewMatch(
  m: MatchDetail,
  p: MatchPlayer,
  heroes: HeroIndex,
  items: Record<string, ConstItem>,
): MatchReview {
  const minutes = m.duration / 60;
  const role = roleOf(m, p);
  const parsed = isParsed(m);
  const won = p.isRadiant === m.radiant_win;
  const bm = Object.fromEntries(Object.entries(p.benchmarks ?? {}).map(([k, v]) => [k, v.pct]));

  // Timings: primera compra de cada ítem caro (≥ 1800 de oro), sin consumibles.
  const seen = new Set<string>();
  const itemTimings: ItemTiming[] = [];
  for (const e of p.purchase_log ?? []) {
    const c = items[e.key];
    if (!c || (c.cost ?? 0) < 1800 || seen.has(e.key)) continue;
    seen.add(e.key);
    itemTimings.push({
      key: e.key,
      name: c.dname ?? e.key,
      time: e.time,
      img: c.img ? "https://cdn.cloudflare.steamstatic.com" + c.img.split("?")[0] : undefined,
    });
  }

  const lh10 = p.lh_t && p.lh_t.length > 10 ? (p.lh_t[10] ?? null) : null;
  const obs = p.obs_placed ?? null;
  const sen = p.sen_placed ?? null;
  const tfp = p.teamfight_participation ?? null;

  // --- Reglas de mejora: [gravedad, texto] ---
  const issues: [number, string][] = [];
  const deathsPer10 = (p.deaths / minutes) * 10;
  if (p.deaths >= 6 || deathsPer10 > 2) {
    issues.push([
      Math.min(1, p.deaths / 12 + 0.2),
      `Moriste ${p.deaths} veces (${deathsPer10.toFixed(1)} cada 10 min). Revisa en la repetición qué tenían en común esas muertes (sin visión, farmeando lejos, sin TP) y juega más pegado a tu equipo o a tus torres en esos momentos.`,
    ]);
  }
  if (role === "core") {
    const gpmPct = bm.gold_per_min;
    if (gpmPct !== undefined && gpmPct < 0.45) {
      issues.push([
        0.9 - gpmPct,
        `Tu GPM (${p.gold_per_min}) está en el percentil ${Math.round(gpmPct * 100)} de los jugadores de ${heroes.nameOf(p.hero_id)}. Prioriza farmear oleadas y campamentos entre peleas y no te quedes sin hacer nada.`,
      ]);
    }
    if (lh10 !== null && lh10 < 40) {
      issues.push([
        (40 - lh10) / 40 + 0.2,
        `Solo ${lh10} last hits al minuto 10 (objetivo para un core: 40+ en línea segura, 45+ en mid). Practica el last hit en una partida de demostración y cuida la línea.`,
      ]);
    }
    const firstBig = itemTimings.find((t) => (items[t.key]?.cost ?? 0) >= 2500);
    if (parsed && firstBig && firstBig.time > 20 * 60) {
      issues.push([
        Math.min(1, (firstBig.time - 20 * 60) / (10 * 60)),
        `Tu primer ítem grande (${firstBig.name}) llegó al ${fmtTime(firstBig.time)}. Apunta a tenerlo antes del 18-20: menos ítems intermedios innecesarios y más farm eficiente.`,
      ]);
    }
    const dmgPct = bm.hero_damage_per_min;
    if (dmgPct !== undefined && dmgPct < 0.3) {
      issues.push([
        0.6 - dmgPct,
        `Tu daño a héroes está en el percentil ${Math.round(dmgPct * 100)}. Como core, entra a las peleas cuando tengas tus ítems clave en lugar de farmear mientras tu equipo pelea.`,
      ]);
    }
  } else {
    if (parsed && obs !== null && obs < minutes / 5) {
      issues.push([
        Math.min(1, 0.4 + (minutes / 5 - obs) / 10),
        `Pusiste ${obs} observers en ${Math.round(minutes)} min. Como support, apunta a ~1 cada 4-5 min y renueva la visión antes de Roshan y de las peleas importantes.`,
      ]);
    }
    if (parsed && sen !== null && sen < 2) {
      issues.push([0.4, `Solo ${sen} sentries: úsalos para quitar wards enemigos y proteger tus zonas de farmeo.`]);
    }
  }
  if (tfp !== null && tfp < 0.5) {
    issues.push([
      0.7 - tfp,
      `Participaste en el ${Math.round(tfp * 100)}% de las kills de tu equipo. Mira el minimapa y súmate a las peleas (o empuja la línea opuesta a propósito, no por quedarte farmeando).`,
    ]);
  }

  const improvements = issues.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, t]) => t);
  const fallbacks = [
    "Revisa los primeros 10 minutos de la repetición: cuántos last hits perdiste y por qué.",
    "Antes de cada pelea, comprueba que tienes TP y que sabes dónde están los 5 enemigos.",
    "Compara tus timings de ítems con la build recomendada (suggest_build) para este héroe.",
  ];
  for (const f of fallbacks) if (improvements.length < 3) improvements.push(f);

  return {
    matchId: m.match_id,
    hero: heroes.nameOf(p.hero_id),
    heroId: p.hero_id,
    won,
    durationSec: m.duration,
    role,
    kda: { kills: p.kills, deaths: p.deaths, assists: p.assists },
    gpm: p.gold_per_min,
    xpm: p.xp_per_min,
    lastHits: p.last_hits,
    denies: p.denies,
    lastHitsAt10: lh10,
    heroDamage: p.hero_damage ?? null,
    towerDamage: p.tower_damage ?? null,
    wards: { observers: obs, sentries: sen },
    teamfightParticipation: tfp,
    benchmarks: bm,
    itemTimings,
    improvements,
    parsed,
  };
}
