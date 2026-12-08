import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const { buildCoachPrompt } = await import("./aiCoach");

describe("buildCoachPrompt", () => {
  it("resume el estado de la partida para Claude", () => {
    const text = buildCoachPrompt({
      patch: "7.42a",
      clock: 346,
      phase: "En partida",
      daytime: false,
      hero: "Troll Warlord",
      position: 1,
      level: 11,
      alive: true,
      gold: 2300,
      kda: [3, 1, 4],
      lastHits: 87,
      gpm: 520,
      xpm: 610,
      items: ["Power Treads", "Ogre Axe"],
      allies: ["Lion"],
      enemies: ["Lina", "Dazzle"],
      nextCore: [{ key: "bfury", name: "Battle Fury", cost: 4100, remaining: 1600, affordable: false, why: "Ítem núcleo más comprado" }],
      nextCounter: [],
      timers: [{ id: "power", label: "Runa de poder", at: 360, inSec: 14 }],
      removedItems: ["Eternal Shroud"],
    });
    expect(text).toContain("Reloj 5:46");
    expect(text).toContain("de noche");
    expect(text).toContain("Troll Warlord, posición 1");
    expect(text).toContain("Battle Fury (faltan 1600 de oro");
    expect(text).toContain("Rivales: Lina, Dazzle");
    expect(text).toContain("Runa de poder en 14s");
    expect(text).toContain("NO existen en este parche (no los recomiendes): Eternal Shroud");
  });
});
