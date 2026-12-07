import defaults from "./weights.json" with { type: "json" };

export type Weights = Omit<typeof defaults, "_comment">;

export const DEFAULT_WEIGHTS: Weights = defaults;

/** Mezcla pesos parciales (por ejemplo, de un archivo del usuario) con los de por defecto. */
export function mergeWeights(partial?: DeepPartial<Weights>): Weights {
  if (!partial) return DEFAULT_WEIGHTS;
  return {
    ...DEFAULT_WEIGHTS,
    ...partial,
    score: { ...DEFAULT_WEIGHTS.score, ...partial.score },
    lowSample: { ...DEFAULT_WEIGHTS.lowSample, ...partial.lowSample },
    positions: { ...DEFAULT_WEIGHTS.positions, ...partial.positions },
    powerCurve: { ...DEFAULT_WEIGHTS.powerCurve, ...partial.powerCurve },
    functionImportance: { ...DEFAULT_WEIGHTS.functionImportance, ...partial.functionImportance },
    rounds: {
      ...DEFAULT_WEIGHTS.rounds,
      ...Object.fromEntries(
        (["1", "2", "3"] as const).map((r) => [r, { ...DEFAULT_WEIGHTS.rounds[r], ...partial.rounds?.[r] }]),
      ),
    },
  } as Weights;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
