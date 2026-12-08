import { describe, expect, it } from "vitest";
import { nextItems, upcomingTimers, type LiveItemPlan } from "../src/live";

const item = (key: string, name: string) => ({ key, name, cost: null, count: 1 });
const plan: LiveItemPlan = {
  build: {
    phases: {
      start: [item("tango", "Tango")],
      early: [item("power_treads", "Power Treads")],
      mid: [item("black_king_bar", "Black King Bar"), item("manta", "Manta Style")],
      late: [item("butterfly", "Butterfly")],
    },
    situational: [{ key: "black_king_bar", name: "Black King Bar", cost: 4050, reasons: ["Mucho daño mágico (60%)"] }],
    role: "core",
    sampleSize: 1000,
  },
  parts: {
    tango: { cost: 90, components: [] },
    power_treads: { cost: 1400, components: ["boots", "gloves", "belt_of_strength"] },
    boots: { cost: 500, components: [] },
    gloves: { cost: 450, components: [] },
    belt_of_strength: { cost: 450, components: [] },
    black_king_bar: { cost: 4050, components: ["ogre_axe", "mithril_hammer"] },
    ogre_axe: { cost: 1000, components: [] },
    mithril_hammer: { cost: 1600, components: [] },
    manta: { cost: 4650, components: [] },
    butterfly: { cost: 5450, components: [] },
  },
};

describe("nextItems", () => {
  it("sigue la build y descuenta los componentes que ya tienes", () => {
    const r = nextItems(plan, ["ogre_axe", "boots"], 1000);
    expect(r[0]).toMatchObject({ key: "power_treads", remaining: 0, affordable: true }); // 1400 - 500 - 1000
    expect(r[1]).toMatchObject({ key: "black_king_bar", remaining: 4050 - 1000 - 1000, affordable: false });
  });

  it("aparte, los situacionales contra el draft rival", () => {
    const r = nextItems(plan, [], 0, "situational");
    expect(r.map((x) => x.key)).toEqual(["black_king_bar"]);
    expect(r[0]!.why).toContain("daño mágico");
  });

  it("no repite lo que ya tienes ni los componentes de tus ítems", () => {
    const r = nextItems({ ...plan, build: { ...plan.build, situational: [], phases: { ...plan.build.phases, early: [item("ogre_axe", "Ogre Axe")] } } }, ["black_king_bar", "power_treads"], 0, "build", 3);
    expect(r.map((x) => x.key)).toEqual(["manta", "butterfly"]);
  });
  it("no sugiere suelto un componente de otro ítem de la build", () => {
    const withPart = { ...plan, build: { ...plan.build, phases: { ...plan.build.phases, early: [item("ogre_axe", "Ogre Axe"), ...plan.build.phases.early] } } };
    expect(nextItems(withPart, [], 0, "build", 5).map((x) => x.key)).not.toContain("ogre_axe");
  });
});

describe("upcomingTimers", () => {
  it("avisa de la runa de poder y del stackeo que vienen", () => {
    const r = upcomingTimers(5 * 60 + 50); // 5:50
    expect(r.find((t) => t.id === "power")).toMatchObject({ at: 360, inSec: 10 });
    expect(r.find((t) => t.id === "stack")).toMatchObject({ at: 353, inSec: 3 });
    expect(r[0]!.id).toBe("stack"); // el más cercano primero
  });

  it("antes del cuerno solo vienen las runas de recompensa", () => {
    expect(upcomingTimers(-30).map((t) => t.id)).toEqual(["bounty"]);
  });

  it("alterna noche y día", () => {
    expect(upcomingTimers(4 * 60 + 30).find((t) => t.id === "daynight")?.label).toBe("Llega la noche");
    expect(upcomingTimers(9 * 60 + 30).find((t) => t.id === "daynight")?.label).toBe("Llega el día");
  });
});
