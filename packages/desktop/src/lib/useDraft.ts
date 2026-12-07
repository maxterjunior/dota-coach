import { useCallback, useEffect, useState } from "react";

/**
 * Estado del draft: 5 slots aliados, 5 enemigos, el slot activo (donde cae el
 * próximo héroe que elijas) y tu posición. Se guarda en localStorage para no
 * perderlo al cerrar la app.
 */
export type Team = "allies" | "enemies";
export type Slots = (number | null)[];

export interface DraftState {
  allies: Slots;
  enemies: Slots;
  active: { team: Team; index: number } | null;
  position: number | null;
}

const KEY = "dota-coach:draft";
const empty = (): DraftState => ({
  allies: [null, null, null, null, null],
  enemies: [null, null, null, null, null],
  active: { team: "allies", index: 0 },
  position: null,
});

/**
 * Un draft se puede precargar desde la URL con ids de héroes, p. ej.
 * `#a=5,2&e=44,26,17&p=2` (aliados, enemigos, posición). Útil para probar y compartir.
 */
function fromHash(): DraftState | null {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("a") && !params.has("e")) return null;
  const ids = (k: string): Slots => {
    const list = (params.get(k) ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 5);
    return [...list, ...Array(5 - list.length).fill(null)];
  };
  const p = Number(params.get("p"));
  const allies = ids("a");
  const enemies = ids("e");
  const free = nextEmpty(allies);
  return { allies, enemies, position: p >= 1 && p <= 5 ? p : null, active: free != null ? { team: "allies", index: free } : null };
}

function load(): DraftState {
  const hashed = fromHash();
  if (hashed) return hashed;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as DraftState | null;
    if (s && s.allies?.length === 5 && s.enemies?.length === 5) return s;
  } catch {
    /* estado corrupto: empezamos de cero */
  }
  return empty();
}

/** Primer slot vacío de un equipo, empezando por `from`. */
function nextEmpty(slots: Slots, from = 0): number | null {
  for (let i = 0; i < 5; i++) {
    const j = (from + i) % 5;
    if (slots[j] == null) return j;
  }
  return null;
}

export function useDraft() {
  const [state, setState] = useState<DraftState>(load);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state));
  }, [state]);

  const taken = new Set([...state.allies, ...state.enemies].filter((x): x is number => x != null));

  /** Pone un héroe en el slot activo (o en el primer libre) y avanza al siguiente vacío. */
  const pick = useCallback((heroId: number, team?: Team) => {
    setState((s) => {
      if ([...s.allies, ...s.enemies].includes(heroId)) return s;
      const t: Team = team ?? s.active?.team ?? "allies";
      const slots = [...s[t]];
      const index = !team && s.active && slots[s.active.index] == null ? s.active.index : nextEmpty(slots);
      if (index == null) return s;
      slots[index] = heroId;
      const next = nextEmpty(slots, index + 1);
      const other: Team = t === "allies" ? "enemies" : "allies";
      const otherNext = nextEmpty(s[other]);
      return {
        ...s,
        [t]: slots,
        active: next != null ? { team: t, index: next } : otherNext != null ? { team: other, index: otherNext } : null,
      };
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
  const reset = useCallback(() => setState((s) => ({ ...empty(), position: s.position })), []);

  return { state, taken, pick, clearSlot, activate, setPosition, reset };
}
