import { describe, expect, it } from "vitest";
import { suggestBuild } from "../src/build";
import { DEFAULT_WEIGHTS } from "../src/recommender/weights";
import { HEROES, profile } from "./helpers";

const items = {
  tango: { id: 44, dname: "Tango", cost: 90, qual: "consumable" },
  broadsword: { id: 3, dname: "Broadsword", cost: 1000, qual: "component" },
  bfury: { id: 145, dname: "Battle Fury", cost: 3900, qual: "epic" },
  eagle: { id: 52, dname: "Eaglesong", cost: 2800, qual: "secret_shop" },
  butterfly: { id: 139, dname: "Butterfly", cost: 5000, qual: "epic" },
  blink: { id: 1, dname: "Blink Dagger", cost: 2250, qual: "component" },
  monkey_king_bar: { id: 135, dname: "Monkey King Bar", cost: 5000, qual: "epic" },
  black_king_bar: { id: 116, dname: "Black King Bar", cost: 4050, qual: "epic" },
  pipe: { id: 90, dname: "Pipe of Insight", cost: 3725, qual: "rare" },
};
const itemIds = Object.fromEntries(Object.entries(items).map(([k, v]) => [String(v.id), k]));

describe("suggestBuild", () => {
  const popularity = {
    start_game_items: { "44": 100 },
    early_game_items: { "44": 50, "3": 20 },
    mid_game_items: { "3": 90, "145": 80, "1": 30 },
    late_game_items: { "52": 99, "139": 70, "145": 60 },
  };

  it("quita consumibles, componentes y repetidos de mid/late, pero deja Blink", () => {
    const b = suggestBuild({ hero: profile(HEROES.jugg), popularity, items, itemIds, enemies: [], weights: DEFAULT_WEIGHTS });
    expect(b.phases.start.map((i) => i.key)).toEqual(["tango"]);
    expect(b.phases.early.map((i) => i.key)).toEqual(["broadsword"]);
    expect(b.phases.mid.map((i) => i.key)).toEqual(["bfury", "blink"]);
    expect(b.phases.late.map((i) => i.key)).toEqual(["butterfly"]);
  });

  it("sugiere situacionales según el draft enemigo y el rol", () => {
    const pa = profile({ ...HEROES.am, id: 44, name: "npc_dota_hero_phantom_assassin", localized_name: "Phantom Assassin" });
    const mages = [profile(HEROES.lion, { physical: 0.1, magical: 0.9, pure: 0 }), profile(HEROES.cm, { physical: 0.1, magical: 0.9, pure: 0 })];
    const core = suggestBuild({ hero: profile(HEROES.jugg), popularity, items, itemIds, enemies: [pa, ...mages], weights: DEFAULT_WEIGHTS });
    const keys = core.situational.map((s) => s.key);
    expect(keys).toContain("monkey_king_bar");
    expect(keys).toContain("black_king_bar");
    expect(keys).not.toContain("pipe"); // pipe es para supports

    const support = suggestBuild({ hero: profile(HEROES.cm), popularity, items, itemIds, enemies: mages, weights: DEFAULT_WEIGHTS, position: 5 });
    expect(support.role).toBe("support");
    expect(support.situational.map((s) => s.key)).toContain("pipe");
  });
});
