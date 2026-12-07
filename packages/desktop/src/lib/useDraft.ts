import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearSlot as clearSlotOf,
  draftFromHash,
  emptyDraft,
  moveAlly as moveAllyOf,
  pickHero,
  restoreDraft,
  type DraftMode,
  type DraftState,
  type PositionFits,
  type Team,
} from "./draft";

export { openPositions, type DraftMode, type DraftState, type Slots, type Team } from "./draft";

/** Conecta el estado del draft (lib/draft.ts) con React y lo guarda en localStorage. */
const KEY = "dota-coach:draft";

function load(): DraftState {
  const hashed = draftFromHash(location.hash);
  if (hashed) return hashed;
  try {
    return restoreDraft(JSON.parse(localStorage.getItem(KEY) ?? "null")) ?? emptyDraft();
  } catch {
    return emptyDraft(); // estado corrupto: empezamos de cero
  }
}

/** `fits`: encaje de cada héroe por posición, para poner a los aliados en su posición más probable. */
export function useDraft(fits?: PositionFits | null) {
  const [state, setState] = useState<DraftState>(load);
  const fitsRef = useRef(fits ?? undefined);
  useEffect(() => {
    fitsRef.current = fits ?? undefined;
  }, [fits]);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state));
  }, [state]);

  const taken = new Set([...state.allies, ...state.enemies].filter((x): x is number => x != null));

  const pick = useCallback((heroId: number, team?: Team, position?: number) => {
    setState((s) => pickHero(s, heroId, team, position, fitsRef.current));
  }, []);

  /** Elige varios aliados de una vez (la pareja de una ronda), cada uno en su posición. */
  const pickMany = useCallback(
    (picks: { heroId: number; position: number }[]) => {
      for (const p of picks) pick(p.heroId, "allies", p.position);
    },
    [pick],
  );

  const moveAlly = useCallback((from: number, toPosition: number) => setState((s) => moveAllyOf(s, from, toPosition)), []);
  const clearSlot = useCallback((team: Team, index: number) => setState((s) => clearSlotOf(s, team, index)), []);
  const activate = useCallback((team: Team, index: number) => {
    setState((s) => ({ ...s, active: { team, index, manual: true } }));
  }, []);

  const setPosition = useCallback((position: number | null) => setState((s) => ({ ...s, position })), []);
  const setMode = useCallback((mode: DraftMode) => setState((s) => ({ ...s, mode })), []);
  const setRoundPositions = useCallback((roundPositions: number[]) => setState((s) => ({ ...s, roundPositions })), []);
  const reset = useCallback(() => setState((s) => ({ ...emptyDraft(), position: s.position, mode: s.mode })), []);

  return { state, taken, pick, pickMany, moveAlly, clearSlot, activate, setPosition, setMode, setRoundPositions, reset };
}
