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

const { buildChatPrompt, HISTORY_LIMIT } = await import("./aiCoach");

describe("buildChatPrompt", () => {
  const input = {
    patch: "7.42a",
    clock: 400,
    phase: "En partida",
    daytime: true,
    hero: "Lina",
    position: 2,
    level: 9,
    alive: true,
    gold: 900,
    kda: [2, 0, 1] as [number, number, number],
    lastHits: 60,
    gpm: 480,
    xpm: 560,
    items: ["Bottle"],
    allies: [],
    enemies: ["Pudge"],
    nextCore: [],
    nextCounter: [],
    timers: [],
    removedItems: [],
  };

  it("incluye el estado, la conversación y la pregunta", () => {
    const text = buildChatPrompt(
      input,
      [
        { role: "coach", text: "- Compra Phase Boots", clock: 346 },
        { role: "user", text: "¿por qué no Arcane?", clock: 380 },
      ],
      "  ¿y si Pudge rota?  ",
    );
    expect(text).toContain("Su héroe: Lina, posición 2");
    expect(text).toContain("[5:46] Coach: - Compra Phase Boots");
    expect(text).toContain("[6:20] Jugador: ¿por qué no Arcane?");
    expect(text).toContain("Pregunta del jugador ahora [6:40]: ¿y si Pudge rota?");
  });

  it("solo reenvía los últimos mensajes", () => {
    const history = Array.from({ length: HISTORY_LIMIT + 3 }, (_, i) => ({ role: "user" as const, text: `msg${i}`, clock: i }));
    const text = buildChatPrompt(input, history, "hola");
    expect(text).not.toContain("msg2\n");
    expect(text).toContain(`msg${HISTORY_LIMIT + 2}`);
    expect(text.match(/Jugador: msg/g)).toHaveLength(HISTORY_LIMIT);
  });
});
