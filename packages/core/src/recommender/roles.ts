import type { ConstAbility, DurationRow } from "../api/types";
import savesJson from "../data/saves.json" with { type: "json" };
import type { HeroInfo } from "../heroes";
import type { Weights } from "./weights";

/**
 * Funciones que un draft necesita cubrir y cómo se calculan para cada héroe.
 *
 * dotaconstants da roles fijos por héroe (Carry, Support, Nuker, Disabler,
 * Initiator, Durable, Escape, Pusher). Los traducimos a funciones del draft:
 *   iniciación  ← Initiator
 *   control     ← Disabler
 *   aguante     ← Durable o estar en la lista de salvadas (data/saves.json)
 *   push        ← Pusher
 *   waveclear   ← Nuker (1) o Pusher (0.5)
 *   daño físico / mágico ← perfil de daño (ver damageProfile)
 * Cada valor va de 0 a 1 por héroe; un equipo "cubre" una función cuando la suma
 * de sus héroes llega a `coverageThreshold`.
 */
export const DRAFT_FUNCTIONS = ["initiation", "control", "physical", "magical", "sustain", "push", "waveclear"] as const;
export type DraftFunction = (typeof DRAFT_FUNCTIONS)[number];

export const FUNCTION_LABELS: Record<DraftFunction, string> = {
  initiation: "iniciación",
  control: "control",
  physical: "daño físico",
  magical: "daño mágico",
  sustain: "aguante/salvadas",
  push: "push",
  waveclear: "waveclear",
};

export interface DamageProfile {
  physical: number;
  magical: number;
  pure: number;
}

export interface HeroProfile {
  hero: HeroInfo;
  functions: Record<DraftFunction, number>;
  damage: DamageProfile;
}

const SAVES = new Set<string>(savesJson.heroes);

/**
 * Perfil de daño aproximado (proporciones que suman 1):
 *  - cada habilidad del héroe con dmg_type cuenta 1 punto para su tipo;
 *  - el ataque básico suma daño físico: 2 si es Carry, 1 si es de agilidad, 0.5 si no;
 *  - el rol Nuker suma 1 a mágico.
 * No es exacto (no mira números de daño), pero distingue bien héroes "de habilidades"
 * de héroes "de ataque".
 */
export function damageProfile(
  hero: HeroInfo,
  abilityKeys: string[],
  abilities: Record<string, ConstAbility>,
): DamageProfile {
  let physical = hero.roles.includes("Carry") ? 2 : hero.primaryAttr === "agi" ? 1 : 0.5;
  let magical = hero.roles.includes("Nuker") ? 1 : 0;
  let pure = 0;
  for (const key of abilityKeys) {
    const raw = abilities[key]?.dmg_type;
    const type = Array.isArray(raw) ? raw[0] : raw;
    if (type === "Physical") physical += 1;
    else if (type === "Magical") magical += 1;
    else if (type === "Pure") pure += 1;
  }
  const total = physical + magical + pure;
  return { physical: physical / total, magical: magical / total, pure: pure / total };
}

export function buildProfile(hero: HeroInfo, damage: DamageProfile): HeroProfile {
  const has = (r: string) => hero.roles.includes(r);
  return {
    hero,
    damage,
    functions: {
      initiation: has("Initiator") ? 1 : 0,
      control: has("Disabler") ? 1 : 0,
      sustain: has("Durable") || SAVES.has(hero.key) ? 1 : 0,
      push: has("Pusher") ? 1 : 0,
      waveclear: Math.min(1, (has("Nuker") ? 1 : 0) + (has("Pusher") ? 0.5 : 0)),
      // El daño puro cuenta para ambos lados a medias.
      physical: damage.physical + damage.pure / 2,
      magical: damage.magical + damage.pure / 2,
    },
  };
}

export type CurveLabel = "early" | "late" | "equilibrado" | "sin datos";

export interface PowerCurve {
  earlyWinrate: number | null;
  lateWinrate: number | null;
  /** lateWinrate - earlyWinrate. Positivo = mejora con el tiempo. */
  delta: number | null;
  label: CurveLabel;
  games: number;
}

/**
 * Curva de poder a partir del winrate por duración de partida (/heroes/{id}/durations).
 * Compara partidas cortas (< earlyMaxSeconds) con largas (≥ lateMinSeconds).
 */
export function powerCurve(rows: DurationRow[], w: Weights["powerCurve"]): PowerCurve {
  let eg = 0,
    ew = 0,
    lg = 0,
    lw = 0,
    total = 0;
  for (const r of rows) {
    total += r.games_played;
    if (r.duration_bin < w.earlyMaxSeconds) {
      eg += r.games_played;
      ew += r.wins;
    } else if (r.duration_bin >= w.lateMinSeconds) {
      lg += r.games_played;
      lw += r.wins;
    }
  }
  if (eg < w.minGames || lg < w.minGames) {
    return { earlyWinrate: null, lateWinrate: null, delta: null, label: "sin datos", games: total };
  }
  const early = ew / eg;
  const late = lw / lg;
  const delta = late - early;
  const label: CurveLabel = delta > w.threshold ? "late" : delta < -w.threshold ? "early" : "equilibrado";
  return { earlyWinrate: early, lateWinrate: late, delta, label, games: total };
}

/** Qué tan bien encaja un héroe en una posición (1..5), solo con roles. 0 = descartado. */
export function positionFit(hero: HeroInfo, position?: number): number {
  if (!position) return 1;
  const has = (r: string) => hero.roles.includes(r);
  // "Support puro": tiene el rol Support y no es Carry ni Durable. No se recomienda para mid ni offlane.
  const pureSupport = has("Support") && !has("Carry") && !has("Durable");
  switch (position) {
    case 1:
      return has("Carry") ? 1 : 0;
    case 2:
      if (pureSupport) return 0;
      return has("Carry") || has("Nuker") ? (has("Escape") ? 1 : 0.8) : 0;
    case 3:
      if (pureSupport) return 0;
      return has("Initiator") || has("Durable") ? (has("Initiator") && has("Durable") ? 1 : 0.8) : 0;
    case 4:
    case 5:
      return has("Support") ? 1 : 0;
    default:
      return 1;
  }
}
