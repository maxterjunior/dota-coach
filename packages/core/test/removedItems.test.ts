import { describe, expect, it } from "vitest";
import { itemChanges, removedItemIds } from "../src/removedItems";
import type { PatchNotes } from "../src/api/types";

const notes = (items: PatchNotes["items"]): PatchNotes => ({ patch_number: "x", patch_name: "x", patch_timestamp: 0, items });

describe("ítems eliminados", () => {
  it("detecta «Item removed from the game» en las notas de Valve", () => {
    const c = itemChanges(notes([
      { ability_id: 692, ability_notes: [{ note: "Item removed from the game" }] },
      { ability_id: 116, ability_notes: [{ note: "Cooldown reduced from 75 to 70" }] },
    ]));
    expect(c).toEqual({ removed: [692], added: [] });
  });

  it("un ítem que vuelve en un parche posterior deja de contar como eliminado", () => {
    const removed = removedItemIds([
      { removed: [692, 50], added: [] },
      { removed: [], added: [50] },
    ]);
    expect([...removed]).toEqual([692]);
  });
});
