/**
 * Estado del draft y sus transiciones, como funciones puras (sin React): así se
 * pueden testear. El hook useDraft solo las conecta con useState y localStorage.
 *
 * Los slots de tu equipo SON las posiciones: el slot i es la posición i + 1
 * (0 = pos 1 carry … 4 = pos 5 hard support).
 *
 * Modos:
 *  - "libre": recomienda un pick para "tu posición" (o para las posiciones libres).
 *  - "rondas": draft 2-2-1 de All Pick. En cada ronda eliges las posiciones que va a
 *    pickear tu equipo y la app recomienda la mejor pareja (o el last pick).
 */
export type Team = "allies" | "enemies";
export type Slots = (number | null)[];
export type DraftMode = "libre" | "rondas";

export interface ActiveSlot {
  team: Team;
  index: number;
  /**
   * true si elegiste el slot con un clic. Si no (el slot activo avanzó solo), un aliado
   * nuevo va a su posición más probable en vez de a este slot.
   */
  manual?: boolean;
}

export interface DraftState {
  /** Índice = posición − 1. */
  allies: Slots;
  enemies: Slots;
  active: ActiveSlot | null;
  /** Modo libre: tu posición. */
  position: number | null;
  mode: DraftMode;
  /** Modo rondas: posiciones que tu equipo va a pickear en la ronda actual. */
  roundPositions: number[];
}

/** Encaje (0-1) de un héroe en cada posición, [pos1 … pos5]. */
export type PositionFits = Record<number, number[]>;

const nulls = (): Slots => [null, null, null, null, null];

export const emptyDraft = (): DraftState => ({
  allies: nulls(),
  enemies: nulls(),
  active: { team: "allies", index: 0 },
  position: null,
  mode: "libre",
  roundPositions: [],
});

/** Primer slot vacío de un equipo, empezando por `from`. */
export function nextEmpty(slots: Slots, from = 0): number | null {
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
 * Posición libre en la que mejor encaja un héroe, o null si no hay datos o no encaja en
 * ninguna. Con empate gana la posición más baja.
 */
export function likelyPosition(fits: number[] | undefined, open: number[]): number | null {
  if (!fits) return null;
  let best: number | null = null;
  for (const p of open) if ((fits[p - 1] ?? 0) > (best ? fits[best - 1]! : 0)) best = p;
  return best;
}

/**
 * Pone un héroe en un slot y avanza al siguiente vacío. Para tu equipo:
 *  1. con `position` va al slot de esa posición (si está libre);
 *  2. si elegiste un slot con un clic, va a ese;
 *  3. si no, a su posición más probable según `fits`;
 *  4. si no hay datos, al slot activo o al primero libre.
 */
export function pickHero(s: DraftState, heroId: number, team?: Team, position?: number, fits?: PositionFits): DraftState {
  if ([...s.allies, ...s.enemies].includes(heroId)) return s;
  const t: Team = team ?? s.active?.team ?? "allies";
  const slots = [...s[t]];
  const activeFree = s.active?.team === t && slots[s.active.index] == null ? s.active.index : null;
  let index: number | null;
  if (t === "allies" && position && slots[position - 1] == null) index = position - 1;
  else if (activeFree != null && (s.active?.manual || t === "enemies")) index = activeFree;
  else {
    const guess = t === "allies" ? likelyPosition(fits?.[heroId], openPositions(slots)) : null;
    index = guess ? guess - 1 : (activeFree ?? nextEmpty(slots));
  }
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
}

/** Cambia la posición de un aliado; si la nueva ya tenía héroe, intercambian lugares. */
export function moveAlly(s: DraftState, from: number, toPosition: number): DraftState {
  const to = toPosition - 1;
  if (from === to || to < 0 || to > 4 || from < 0 || from > 4) return s;
  const allies = [...s.allies];
  [allies[from], allies[to]] = [allies[to] ?? null, allies[from] ?? null];
  // Si el slot activo quedó ocupado por el cambio, el activo pasa al primer hueco.
  let active = s.active;
  const free = nextEmpty(allies);
  if (active?.team === "allies" && allies[active.index] != null && free != null) active = { team: "allies", index: free };
  return { ...s, allies, active, roundPositions: s.roundPositions.filter((p) => allies[p - 1] == null) };
}

/** Vacía un slot y lo deja activo (elegido a mano: el próximo héroe va ahí). */
export function clearSlot(s: DraftState, team: Team, index: number): DraftState {
  const slots = [...s[team]];
  slots[index] = null;
  return { ...s, [team]: slots, active: { team, index, manual: true } };
}

/**
 * Un draft se puede precargar desde la URL con ids de héroes, p. ej.
 * `#a=5,0,0,0,26&e=44,26,17&p=2&m=rondas` (aliados por posición, 0 = vacío; enemigos;
 * tu posición; modo).
 */
export function draftFromHash(hash: string): DraftState | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (!params.has("a") && !params.has("e") && !params.has("m")) return null;
  const ids = (k: string): Slots => {
    const list = (params.get(k) ?? "")
      .split(",")
      .filter(Boolean)
      .slice(0, 5)
      .map((x) => (Number.isInteger(Number(x)) && Number(x) > 0 ? Number(x) : null));
    return [...list, ...Array<null>(5 - list.length).fill(null)];
  };
  const p = Number(params.get("p"));
  const allies = ids("a");
  const free = nextEmpty(allies);
  const rp = (params.get("r") ?? "").split(",").map(Number).filter((n) => n >= 1 && n <= 5);
  return {
    ...emptyDraft(),
    allies,
    enemies: ids("e"),
    position: p >= 1 && p <= 5 ? p : null,
    mode: params.get("m") === "rondas" ? "rondas" : "libre",
    roundPositions: rp,
    active: free != null ? { team: "allies", index: free } : null,
  };
}

/**
 * Lee un draft guardado. Versiones anteriores guardaban los aliados en orden de pick, con
 * su posición aparte (`allyPositions`): se pasan a su slot de posición, y los que no
 * tenían, a los huecos. Devuelve null si el estado no sirve.
 */
export function restoreDraft(raw: unknown): DraftState | null {
  const s = raw as (Partial<DraftState> & { allyPositions?: (number | null)[] }) | null;
  if (!s || s.allies?.length !== 5 || s.enemies?.length !== 5) return null;
  const { allyPositions, ...rest } = s;
  if (!allyPositions) return { ...emptyDraft(), ...rest };
  const allies = nulls();
  const unplaced: number[] = [];
  s.allies.forEach((id, i) => {
    if (id == null) return;
    const p = allyPositions[i];
    if (p && allies[p - 1] == null) allies[p - 1] = id;
    else unplaced.push(id);
  });
  for (const id of unplaced) allies[nextEmpty(allies)!] = id;
  return { ...emptyDraft(), ...rest, allies };
}
