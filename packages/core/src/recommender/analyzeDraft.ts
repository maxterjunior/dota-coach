import { DRAFT_FUNCTIONS, FUNCTION_LABELS, type DraftFunction, type HeroProfile, type PowerCurve } from "./roles";
import { teamTotals } from "./recommendPick";
import type { Weights } from "./weights";

/**
 * Análisis de draft: qué funciones cubre cada equipo, qué le falta, cómo se reparte
 * el daño y si el equipo es más fuerte en early o en late (curva de poder media).
 */
export interface TeamAnalysis {
  heroes: { id: number; name: string; curve: PowerCurve | null }[];
  functions: Record<DraftFunction, number>;
  covered: DraftFunction[];
  missing: DraftFunction[];
  damage: { physical: number; magical: number; pure: number };
  /** Media de (winrate late − winrate early) de sus héroes. */
  curveDelta: number | null;
  curveLabel: "early" | "late" | "equilibrado" | "sin datos";
}

export interface DraftAnalysis {
  allies: TeamAnalysis;
  enemies: TeamAnalysis;
  alerts: string[];
}

export function analyzeTeam(
  team: HeroProfile[],
  curves: Map<number, PowerCurve>,
  w: Weights,
): TeamAnalysis {
  const functions = teamTotals(team);
  const covered = DRAFT_FUNCTIONS.filter((f) => functions[f] >= w.coverageThreshold);
  const missing = DRAFT_FUNCTIONS.filter((f) => functions[f] < w.coverageThreshold);

  const dmg = { physical: 0, magical: 0, pure: 0 };
  for (const p of team) {
    dmg.physical += p.damage.physical;
    dmg.magical += p.damage.magical;
    dmg.pure += p.damage.pure;
  }
  const total = dmg.physical + dmg.magical + dmg.pure || 1;

  const deltas = team.map((p) => curves.get(p.hero.id)?.delta).filter((d): d is number => d != null);
  const curveDelta = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null;
  const t = w.powerCurve.threshold / 2; // a nivel equipo las diferencias se diluyen
  const curveLabel =
    curveDelta == null ? "sin datos" : curveDelta > t ? "late" : curveDelta < -t ? "early" : "equilibrado";

  return {
    heroes: team.map((p) => ({ id: p.hero.id, name: p.hero.name, curve: curves.get(p.hero.id) ?? null })),
    functions,
    covered,
    missing,
    damage: { physical: dmg.physical / total, magical: dmg.magical / total, pure: dmg.pure / total },
    curveDelta,
    curveLabel,
  };
}

export function analyzeDraft(
  allies: HeroProfile[],
  enemies: HeroProfile[],
  curves: Map<number, PowerCurve>,
  w: Weights,
): DraftAnalysis {
  const a = analyzeTeam(allies, curves, w);
  const e = analyzeTeam(enemies, curves, w);
  const alerts: string[] = [];

  if (allies.length) {
    const important: DraftFunction[] = ["initiation", "control", "waveclear", "sustain"];
    for (const f of a.missing.filter((m) => important.includes(m))) {
      alerts.push(`A tu equipo le falta ${FUNCTION_LABELS[f]}.`);
    }
    if (a.damage.physical > 0.7) alerts.push("Tu daño es casi todo físico: el rival puede armarse con armadura (Ghost Scepter, Shiva's, Assault).");
    if (a.damage.magical > 0.65) alerts.push("Tu daño es casi todo mágico: una BKB o Pipe enemiga te puede dejar sin daño.");
  }
  if (enemies.length) {
    if (e.damage.magical > 0.55) alerts.push("El rival hace mucho daño mágico: considera BKB, Pipe o Glimmer Cape.");
    if (e.damage.physical > 0.65) alerts.push("El rival depende del daño físico: Ghost Scepter, Shiva's Guard o Halberd rinden bien.");
    if (e.functions.control >= 3) alerts.push("El rival tiene mucho control: BKB, Linken's o Lotus Orb y no ir separados.");
  }
  if (a.curveDelta != null && e.curveDelta != null && allies.length && enemies.length) {
    const diff = a.curveDelta - e.curveDelta;
    if (diff < -0.02) alerts.push("El rival escala mejor: busca ganar antes del minuto ~35 (presión temprana, Roshan, torres).");
    else if (diff > 0.02) alerts.push("Escalas mejor que el rival: evita peleas forzadas al inicio y farmea hasta tus ítems clave.");
  }
  return { allies: a, enemies: e, alerts };
}
