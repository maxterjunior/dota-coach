import { useCallback, useEffect, useState } from "react";

/**
 * Estado del draft: 5 slots aliados, 5 enemigos, el slot activo (donde cae el
 * próximo héroe que elijas), el modo y las posiciones. Se guarda en localStorage
 * para no perderlo al cerrar la app.
 *
 * Los slots de tu equipo SON las posiciones: el slot i es la posición i + 1
 * (0 = pos 1 carry … 4 = pos 5 hard support). Al marcar a qué posición va un aliado,
 * las recomendaciones solo consideran las posiciones que siguen libres.
 *
 * Modos:
 *  - "libre": recomienda un pick para "tu posición" (o para las posiciones libres).
 *  - "rondas": draft 2-2-1 de All Pick. En cada ronda eliges las posiciones que va a
 *    pickear tu equipo y la app recomienda la mejor pareja (o el last pick).
 */
export type Team = "allies" | "enemies";
export type Slots = (number | null)[];
export type DraftMode = "libre" | "rondas";

export interface DraftState {
  /** Índice = posición − 1. */
  allies: Slots;
  enemies: Slots;
  active: { team: Team; index: number } | null;
  /** Modo libre: tu posición. */
  position: number | null;
  mode: DraftMode;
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

/** Posiciones (1-5) de tu equipo que aún no tienen héroe. */
export function openPositions(allies: Slots): number[] {
  return [1, 2, 3, 4, 5].filter((p) => allies[p - 1] == null);
}

/**
 * Un draft se puede precargar desde la URL con ids de héroes, p. ej.
 * `#a=5,0,0,0,26&e=44,26,17&p=2&m=rondas` (aliados por posición, 0 = vacío; enemigos;
 * tu posición; modo).
 */
function fromHash(): DraftState | null {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("a") && !params.has("e") && !params.has("m")) return null;
  const ids = (k: string): Slots => {
    const list = (params.get(k) ?? "")
      .split(",")
      .filter(Boolean)
      .slice(0, 5)
      .map((x) => (Number.isInteger(Number(x)) && Number(x) > 0 ? Number(x) : null));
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

/**
 * Versiones anteriores guardaban los aliados en orden de pick, con su posición aparte
 * (`allyPositions`). Los pasa a su slot de posición; los que no tenían, a los huecos.
 */
function migrate(s: Partial<DraftState> & { allyPositions?: (number | null)[] }): Partial<DraftState> {
  const { allyPositions, ...rest } = s;
  if (!allyPositions || !s.allies) return rest;
  const allies: Slots = nulls();
  const unplaced: number[] = [];
  s.allies.forEach((id, i) => {
    if (id == null) return;
    const p = allyPositions[i];
    if (p && allies[p - 1] == null) allies[p - 1] = id;
    else unplaced.push(id);
  });
  for (const id of unplaced) allies[nextEmpty(allies)!] = id;
  return { ...rest, allies };
}

function load(): DraftState {
  const hashed = fromHash();
  if (hashed) return hashed;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Partial<DraftState> & { allyPositions?: (number | null)[] }) | null;
    if (s && s.allies?.length === 5 && s.enemies?.length === 5) return { ...empty(), ...migrate(s) };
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

  /**
   * Pone un héroe en un slot y avanza al siguiente vacío. Para tu equipo, con `position`
   * va al slot de esa posición (si está libre); si no, al slot activo o al primero libre.
   */
  const pick = useCallback((heroId: number, team?: Team, position?: number) => {
    setState((s) => {
      if ([...s.allies, ...s.enemies].includes(heroId)) return s;
      const t: Team = team ?? s.active?.team ?? "allies";
      const slots = [...s[t]];
      const index =
        t === "allies" && position && slots[position - 1] == null
          ? position - 1
          : s.active?.team === t && slots[s.active.index] == null
            ? s.active.index
            : nextEmpty(slots);
      if (index == null) return s;
      slots[index] = heroId;
      const next = nextEmpty(slots, index + 1);
      const other: Team = t === "allies" ? "enemies" : "allies";
      const otherNext = nextEmpty(s[other]);
      return {
        ...s,
        [t]: slots,
        // La posición ya ocupada sale de la lista de la ronda.
        roundPositions: t === "allies" ? s.roundPositions.filter((p) => p !== index + 1) : s.roundPositions,
        active: next != null ? { team: t, index: next } : otherNext != null ? { team: other, index: otherNext } : null,
      };
    });
  }, []);

  /** Elige varios aliados de una vez (la pareja de una ronda), cada uno en su posición. */
  const pickMany = useCallback(
    (picks: { heroId: number; position: number }[]) => {
      for (const p of picks) pick(p.heroId, "allies", p.position);
    },
    [pick],
  );

  /** Cambia la posición de un aliado; si la nueva ya tenía héroe, intercambian lugares. */
  const moveAlly = useCallback((from: number, toPosition: number) => {
    setState((s) => {
      const to = toPosition - 1;
      if (from === to || to < 0 || to > 4) return s;
      const allies = [...s.allies];
      [allies[from], allies[to]] = [allies[to] ?? null, allies[from] ?? null];
      // Si el slot activo quedó ocupado por el cambio, el activo pasa al primer hueco.
      let active = s.active;
      const free = nextEmpty(allies);
      if (active?.team === "allies" && allies[active.index] != null && free != null) active = { team: "allies", index: free };
      return { ...s, allies, active, roundPositions: s.roundPositions.filter((p) => allies[p - 1] == null) };
    });
  }, []);

  const clearSlot = useCallback((team: Team, index: number) => {
    setState((s) => {
      const slots = [...s[team]];
      slots[index] = null;
      return { ...s, [team]: slots, active: { team, index } };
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

  return { state, taken, pick, pickMany, moveAlly, clearSlot, activate, setPosition, setMode, setRoundPositions, reset };
}
