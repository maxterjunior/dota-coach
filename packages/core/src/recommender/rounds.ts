import type { MatchupRow } from "../api/types";
import {
  jointCoverage,
  recommendPick,
  teamNeed,
  type Recommendation,
  type RecommendInput,
  type Vulnerability,
} from "./recommendPick";
import { FUNCTION_LABELS, type DraftFunction, type HeroProfile } from "./roles";
import type { Weights } from "./weights";

/**
 * MODO RONDAS (draft 2-2-1)
 * =========================
 *
 * En All Pick cada equipo elige en rondas sin ver los picks del rival de esa ronda:
 *   ronda 1: 2 picks · ronda 2: 2 picks · ronda 3: 1 pick (last pick).
 * Los picks rivales se revelan al terminar cada ronda.
 *
 * Por eso lo que conviene cambia con la ronda (pesos en weights.json → "rounds"):
 *   - Ronda 1: casi no hay información del rival y el rival puede responder a todo.
 *     Importan la SEGURIDAD (que el héroe no tenga counters claros) y el meta.
 *   - Ronda 2: mezcla de counter a lo revelado y seguridad.
 *   - Ronda 3 (last pick): el rival ya no puede responder ⇒ counter puro.
 *
 * SEGURIDAD: con los matchups del propio héroe se calcula su "vulnerabilidad" =
 * media de sus N peores ventajas (ya ponderadas por muestra). Un héroe cuya peor
 * media es −2 pp es difícil de counterear; uno con −9 pp tiene counters claros.
 *
 * PAREJAS: en las rondas de 2 picks se combinan los mejores candidatos de cada
 * posición pedida. El puntaje de la pareja es la suma de los individuales, pero la
 * cobertura de funciones se calcula EN CONJUNTO: si los dos aportan solo control,
 * no se cuenta dos veces lo que el equipo necesitaba una sola vez.
 */

export type Round = 1 | 2 | 3;
export const ROUND_PICKS: Record<Round, number> = { 1: 2, 2: 2, 3: 1 };

/** Ronda actual según cuántos héroes tiene ya tu equipo (0-1 ⇒ 1, 2-3 ⇒ 2, 4 ⇒ 3). */
export function roundFromAllies(alliesPicked: number): Round {
  return alliesPicked < 2 ? 1 : alliesPicked < 4 ? 2 : 3;
}

/**
 * Picks que le faltan a tu equipo para cerrar la ronda actual. La ronda 1 termina con
 * 2 héroes, la 2 con 4 y la 3 con 5: si ya elegiste uno de la pareja, falta 1.
 */
export function picksLeftInRound(alliesPicked: number): number {
  const round = roundFromAllies(alliesPicked);
  const end = round === 1 ? 2 : round === 2 ? 4 : 5;
  return Math.max(0, end - alliesPicked);
}

/** Vulnerabilidad de un héroe a partir de SUS matchups (ver explicación arriba). */
export function vulnerability(
  rows: MatchupRow[],
  w: Pick<Weights, "matchupPriorGames" | "minMatchupGames" | "vulnerabilityWorstN">,
  nameOf: (id: number) => string,
): Vulnerability | null {
  const games = rows.reduce((s, r) => s + r.games_played, 0);
  if (!games) return null;
  const baseline = rows.reduce((s, r) => s + r.wins, 0) / games;
  const advs = rows
    .filter((r) => r.games_played >= w.minMatchupGames)
    .map((r) => ({
      heroId: r.hero_id,
      name: nameOf(r.hero_id),
      advantage: (r.wins / r.games_played - baseline) * (r.games_played / (r.games_played + w.matchupPriorGames)),
    }))
    .sort((a, b) => a.advantage - b.advantage);
  const worst = advs.slice(0, w.vulnerabilityWorstN);
  if (!worst.length) return null;
  return { value: worst.reduce((s, x) => s + x.advantage, 0) / worst.length, worst };
}

export interface RoundInput extends Omit<RecommendInput, "position" | "limit" | "scoreWeights"> {
  /** Posiciones que tu equipo va a pickear en esta ronda (2, o 1 en el last pick). */
  positions: number[];
  round: Round;
  limit?: number;
}

export interface RoundPick {
  position: number;
  rec: Recommendation;
}

export interface RoundSuggestion {
  picks: RoundPick[];
  score: number;
  /** Funciones que la pareja cubre en conjunto. */
  covers: DraftFunction[];
  reasons: string[];
}

export interface RoundResult {
  round: Round;
  positions: number[];
  suggestions: RoundSuggestion[];
  /** Mejores opciones por posición, por si quieres armar otra combinación. */
  byPosition: { position: number; options: Recommendation[] }[];
}

export function recommendRound(input: RoundInput): RoundResult {
  const w = input.weights;
  const scoreWeights = w.rounds[String(input.round) as "1" | "2" | "3"];
  const k = w.pairCandidatesPerPosition;
  const lists = input.positions.map((position) => ({
    position,
    options: recommendPick({ ...input, position, limit: k, scoreWeights }),
  }));

  const byId = new Map(input.profiles.map((p) => [p.hero.id, p]));
  const allies = input.allies.map((id) => byId.get(id)).filter((p): p is HeroProfile => !!p);
  const need = teamNeed(allies, w);
  const sCov = { ...w.score, ...scoreWeights }.coverage;

  let suggestions: RoundSuggestion[];
  if (lists.length === 1) {
    const { position, options } = lists[0]!;
    suggestions = options.map((rec) => ({ picks: [{ position, rec }], score: rec.score, covers: rec.covers, reasons: rec.reasons }));
  } else {
    const [a, b] = lists as [(typeof lists)[0], (typeof lists)[0]];
    suggestions = [];
    for (const ra of a.options) {
      for (const rb of b.options) {
        if (ra.heroId === rb.heroId) continue;
        const pa = byId.get(ra.heroId)!;
        const pb = byId.get(rb.heroId)!;
        const joint = jointCoverage(need, [pa, pb], w);
        const jointScore = Math.min(2, joint.covered / w.coverageScale);
        // Se quita la cobertura individual (contada dos veces) y se pone la conjunta.
        const score = ra.score + rb.score - sCov * (ra.breakdown.coverage + rb.breakdown.coverage) + sCov * jointScore;
        suggestions.push({
          picks: [
            { position: a.position, rec: ra },
            { position: b.position, rec: rb },
          ],
          score: Math.round(score * 100) / 100,
          covers: joint.covers,
          reasons: joint.covers.length ? [`Juntos cubren: ${joint.covers.map((f) => FUNCTION_LABELS[f]).join(", ")}`] : [],
        });
      }
    }
    suggestions.sort((x, y) => y.score - x.score);
    // La misma pareja con posiciones invertidas cuenta una sola vez (se queda la de más puntaje).
    const seen = new Set<string>();
    suggestions = suggestions.filter((s) => {
      const key = s.picks.map((p) => p.rec.heroId).sort((x, y) => x - y).join("-");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  return {
    round: input.round,
    positions: input.positions,
    suggestions: suggestions.slice(0, input.limit ?? 5),
    byPosition: lists.map((l) => ({ position: l.position, options: l.options.slice(0, 5) })),
  };
}
