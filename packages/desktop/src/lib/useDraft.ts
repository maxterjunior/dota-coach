import { useCallback, useEffect, useState } from "react";

/**
 * Estado del draft: 5 slots aliados, 5 enemigos, el slot activo (donde cae el
 * próximo héroe que elijas), el modo y las posiciones. Se guarda en localStorage
 * para no perderlo al cerrar la app.
 *
 * Modos:
 *  - "libre": recomienda un pick para "tu posición".
 *  - "rondas": draft 2-2-1 de All Pick. En cada ronda eliges las posiciones que va a
 *    pickear tu equipo y la app recomienda la mejor pareja (o el last pick).
 */
export type Team = "allies" | "enemies";
export type Slots = (number | null)[];
export type DraftMode = "libre" | "rondas";

export interface DraftState {
  allies: Slots;
  enemies: Slots;
  active: { team: Team; index: number } | null;
  /** Modo libre: tu posición. */
  position: number | null;
  mode: DraftMode;
  /** Posición asignada a cada slot aliado (se llena al elegir en modo rondas). */
  allyPositions: (number | null)[];
  /** Modo rondas: posiciones que tu equipo va a pickear en la ronda actual. */
  roundPositions: number[];
}

const KEY = "dota-coach:draft";
const nulls = () => [null, null, null, null, null];
const empty = (): DraftState => ({
  allies: nulls(),
  enemies: nulls(),
  active: { team: "allies", index: 0 },
  position: null,
  mode: "libre",
  allyPositions: nulls(),
  roundPositions: [],
});

/** Primer slot vacío de un equipo, empezando por `from`. */
function nextEmpty(slots: Slots, from = 0): number | null {
  for (let i = 0; i < 5; i++) {
    const j = (from + i) % 5;
    if (slots[j] == null) return j;
  }
  return null;
}

/**
 * Un draft se puede precargar desde la URL con ids de héroes, p. ej.
 * `#a=5,2&e=44,26,17&p=2&m=rondas` (aliados, enemigos, posición, modo).
 */
function fromHash(): DraftState | null {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("a") && !params.has("e") && !params.has("m")) return null;
  const ids = (k: string): Slots => {
    const list = (params.get(k) ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 5);
    return [...list, ...Array(5 - list.length).fill(null)];
  };
  const p = Number(params.get("p"));
  const allies = ids("a");
  const free = nextEmpty(allies);
  const rp = (params.get("r") ?? "").split(",").map(Number).filter((n) => n >= 1 && n <= 5);
  return {
    ...empty(),
    allies,
    enemies: ids("e"),
    position: p >= 1 && p <= 5 ? p : null,
    mode: params.get("m") === "rondas" ? "rondas" : "libre",
    roundPositions: rp,
    active: free != null ? { team: "allies", index: free } : null,
  };
}

function load(): DraftState {
  const hashed = fromHash();
  if (hashed) return hashed;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<DraftState> | null;
    if (s && s.allies?.length === 5 && s.enemies?.length === 5) return { ...empty(), ...s };
  } catch {
    /* estado corrupto: empezamos de cero */
  }
  return empty();
}

export function useDraft() {
  const [state, setState] = useState<DraftState>(load);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state));
  }, [state]);

  const taken = new Set([...state.allies, ...state.enemies].filter((x): x is number => x != null));

  /** Pone un héroe en el slot activo (o en el primer libre) y avanza al siguiente vacío. */
  const pick = useCallback((heroId: number, team?: Team, position?: number) => {
    setState((s) => {
      if ([...s.allies, ...s.enemies].includes(heroId)) return s;
      const t: Team = team ?? s.active?.team ?? "allies";
      const slots = [...s[t]];
      const index = !team && s.active?.team === t && slots[s.active.index] == null ? s.active.index : nextEmpty(slots);
      if (index == null) return s;
      slots[index] = heroId;
      const allyPositions = [...s.allyPositions];
      if (t === "allies") allyPositions[index] = position ?? null;
      const next = nextEmpty(slots, index + 1);
      const other: Team = t === "allies" ? "enemies" : "allies";
      const otherNext = nextEmpty(s[other]);
      return {
        ...s,
        [t]: slots,
        allyPositions,
        // La posición ya elegida sale de la lista de la ronda.
        roundPositions: position ? s.roundPositions.filter((p) => p !== position) : s.roundPositions,
        active: next != null ? { team: t, index: next } : otherNext != null ? { team: other, index: otherNext } : null,
      };
    });
  }, []);

  /** Elige varios aliados de una vez (la pareja de una ronda), cada uno con su posición. */
  const pickMany = useCallback(
    (picks: { heroId: number; position: number }[]) => {
      for (const p of picks) pick(p.heroId, "allies", p.position);
    },
    [pick],
  );

  const clearSlot = useCallback((team: Team, index: number) => {
    setState((s) => {
      const slots = [...s[team]];
      slots[index] = null;
      const allyPositions = [...s.allyPositions];
      if (team === "allies") allyPositions[index] = null;
      return { ...s, [team]: slots, allyPositions, active: { team, index } };
    });
  }, []);

  const activate = useCallback((team: Team, index: number) => {
    setState((s) => ({ ...s, active: { team, index } }));
  }, []);

  const setPosition = useCallback((position: number | null) => setState((s) => ({ ...s, position })), []);
  const setMode = useCallback((mode: DraftMode) => setState((s) => ({ ...s, mode })), []);
  const setRoundPositions = useCallback((roundPositions: number[]) => setState((s) => ({ ...s, roundPositions })), []);
  const reset = useCallback(
    () => setState((s) => ({ ...empty(), position: s.position, mode: s.mode })),
    [],
  );

  return { state, taken, pick, pickMany, clearSlot, activate, setPosition, setMode, setRoundPositions, reset };
}
