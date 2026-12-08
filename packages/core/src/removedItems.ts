import type { PatchNotes } from "./api/types";

/**
 * Ítems eliminados del juego, según las notas de parche oficiales de Valve.
 *
 * dotaconstants (de donde sale la lista de ítems) sigue trayendo ítems que ya no existen
 * (Eternal Shroud se quitó en 7.41) y no los marca. Valve sí lo dice en sus notas: «Item
 * removed from the game». Si un parche posterior lo vuelve a agregar, deja de contar.
 */
export interface ItemChanges {
  removed: number[];
  added: number[];
}

const REMOVED = /removed from the game/i;
const ADDED = /\b(re-?added|added back|added to the game|returns to the game)\b/i;

/** Ids de ítems que un parche quita o vuelve a agregar (de las notas en inglés). */
export function itemChanges(notes: PatchNotes): ItemChanges {
  const out: ItemChanges = { removed: [], added: [] };
  for (const it of [...(notes.items ?? []), ...(notes.neutral_items ?? [])]) {
    const lines = (it.ability_notes ?? []).map((n) => n.note);
    if (lines.some((l) => REMOVED.test(l))) out.removed.push(it.ability_id);
    else if (lines.some((l) => ADDED.test(l))) out.added.push(it.ability_id);
  }
  return out;
}

/** Ids eliminados al día de hoy, aplicando los cambios de cada parche en orden. */
export function removedItemIds(changesInOrder: ItemChanges[]): Set<number> {
  const removed = new Set<number>();
  for (const c of changesInOrder) {
    for (const id of c.removed) removed.add(id);
    for (const id of c.added) removed.delete(id);
  }
  return removed;
}
