import { describe, expect, it } from "vitest";
import {
  clearSlot,
  draftFromHash,
  emptyDraft,
  likelyPosition,
  moveAlly,
  openPositions,
  pickHero,
  restoreDraft,
  type DraftState,
  type PositionFits,
} from "./draft";

// Encaje por posición [pos1 … pos5]: Anti-Mage carry, Crystal Maiden support (más pos 5), Pudge offlane/soft.
const FITS: PositionFits = {
  1: [1, 0.3, 0, 0, 0],
  5: [0, 0, 0, 0.8, 1],
  14: [0, 0.4, 1, 0.9, 0],
};

const draft = (over: Partial<DraftState> = {}): DraftState => ({ ...emptyDraft(), ...over });

describe("pickHero", () => {
  it("con posición, el aliado va al slot de esa posición", () => {
    const s = pickHero(draft(), 5, "allies", 4);
    expect(s.allies).toEqual([null, null, null, 5, null]);
  });

  it("sin slot marcado, el aliado va a su posición más probable", () => {
    let s = pickHero(draft(), 5, undefined, undefined, FITS);
    expect(s.allies[4]).toBe(5); // Crystal Maiden → pos 5
    s = pickHero(s, 1, undefined, undefined, FITS);
    expect(s.allies[0]).toBe(1); // Anti-Mage → pos 1
  });

  it("si su mejor posición está ocupada, va a la siguiente en la que encaja", () => {
    const s = pickHero(draft({ allies: [null, null, null, null, 99] }), 5, "allies", undefined, FITS);
    expect(s.allies[3]).toBe(5);
  });

  it("si marcaste un slot con un clic, el aliado va ahí aunque encaje mejor en otro", () => {
    const s = pickHero(draft({ active: { team: "allies", index: 1, manual: true } }), 5, undefined, undefined, FITS);
    expect(s.allies[1]).toBe(5);
    expect(s.active?.manual).toBeFalsy(); // el siguiente vuelve a ser automático
  });

  it("sin datos de encaje, usa el slot activo", () => {
    const s = pickHero(draft({ active: { team: "allies", index: 2 } }), 5);
    expect(s.allies[2]).toBe(5);
  });

  it("los rivales van al slot activo o al primero libre", () => {
    const s = pickHero(draft(), 44, "enemies");
    expect(s.enemies[0]).toBe(44);
  });

  it("no repite héroes y saca la posición ocupada de la ronda", () => {
    let s = pickHero(draft({ roundPositions: [3, 5] }), 5, "allies", 5);
    expect(s.roundPositions).toEqual([3]);
    s = pickHero(s, 5, "enemies");
    expect(s.enemies.every((x) => x == null)).toBe(true);
  });
});

describe("moveAlly", () => {
  it("mueve a un aliado a una posición libre", () => {
    const s = moveAlly(draft({ allies: [5, null, null, null, null] }), 0, 5);
    expect(s.allies).toEqual([null, null, null, null, 5]);
  });

  it("si la posición está ocupada, intercambian", () => {
    const s = moveAlly(draft({ allies: [5, null, 14, null, null] }), 0, 3);
    expect(s.allies).toEqual([14, null, 5, null, null]);
  });

  it("ignora movimientos inválidos", () => {
    const s = draft({ allies: [5, null, null, null, null] });
    expect(moveAlly(s, 0, 1)).toBe(s);
    expect(moveAlly(s, 0, 6)).toBe(s);
  });
});

describe("clearSlot", () => {
  it("vacía el slot y lo deja marcado para el próximo héroe", () => {
    const s = clearSlot(draft({ allies: [5, null, null, null, null] }), "allies", 0);
    expect(s.allies[0]).toBeNull();
    expect(s.active).toEqual({ team: "allies", index: 0, manual: true });
  });
});

describe("posiciones", () => {
  it("openPositions lista las posiciones sin héroe", () => {
    expect(openPositions([5, null, 14, null, null])).toEqual([2, 4, 5]);
  });
  it("likelyPosition elige la libre con mejor encaje, o null", () => {
    expect(likelyPosition(FITS[14], [2, 4, 5])).toBe(4);
    expect(likelyPosition(FITS[1], [4, 5])).toBeNull();
    expect(likelyPosition(undefined, [1])).toBeNull();
  });
});

describe("guardar y cargar", () => {
  it("lee el draft de la URL: aliados por posición con 0 como hueco", () => {
    const s = draftFromHash("#a=5,0,0,0,26&e=44&p=2&m=rondas&r=3,5")!;
    expect(s.allies).toEqual([5, null, null, null, 26]);
    expect(s.enemies).toEqual([44, null, null, null, null]);
    expect(s.position).toBe(2);
    expect(s.mode).toBe("rondas");
    expect(s.roundPositions).toEqual([3, 5]);
    expect(draftFromHash("#otra=1")).toBeNull();
  });

  it("migra el formato viejo (aliados en orden de pick + allyPositions)", () => {
    const s = restoreDraft({ ...emptyDraft(), allies: [5, 1, 14, null, null], allyPositions: [5, null, 3, null, null] })!;
    expect(s.allies).toEqual([1, null, 14, null, 5]);
    expect("allyPositions" in s).toBe(false);
  });

  it("descarta estados rotos", () => {
    expect(restoreDraft(null)).toBeNull();
    expect(restoreDraft({ allies: [1] })).toBeNull();
  });
});
