import { describe, expect, it } from "vitest";
import { analyzeDraft } from "../src/recommender/analyzeDraft";
import { matchupAdvantage, recommendPick, type RecommendInput } from "../src/recommender/recommendPick";
import { powerCurve, positionFit, type PowerCurve } from "../src/recommender/roles";
import { DEFAULT_WEIGHTS, mergeWeights } from "../src/recommender/weights";
import { HEROES, profile, rows } from "./helpers";

const physical = { physical: 0.9, magical: 0.1, pure: 0 };
const magical = { physical: 0.15, magical: 0.85, pure: 0 };

const profiles = [
  profile(HEROES.axe, physical),
  profile(HEROES.cm, magical),
  profile(HEROES.am, physical),
  profile(HEROES.lion, magical),
  profile(HEROES.pudge, magical),
  profile(HEROES.sniper, physical),
  profile(HEROES.jugg, physical),
  profile(HEROES.oracle, magical),
];

function input(over: Partial<RecommendInput> = {}): RecommendInput {
  return {
    profiles,
    stats: new Map(),
    enemyMatchups: new Map(),
    allies: [],
    enemies: [],
    weights: DEFAULT_WEIGHTS,
    limit: 10,
    ...over,
  };
}

describe("matchupAdvantage", () => {
  it("calcula la ventaja relativa al winrate base del enemigo y la encoge según la muestra", () => {
    // El enemigo gana 50% en total; contra el héroe 2 solo gana 40% en 400 partidas.
    const r = rows([2, 400, 160], [5, 600, 340]);
    const adv = matchupAdvantage(r, 2, { matchupPriorGames: 40 })!;
    // baseline = 500/1000 = 0.5; crudo = 0.5 - 0.4 = 0.1; encogido = 0.1 * 400/440
    expect(adv.advantage).toBeCloseTo(0.1 * (400 / 440), 6);
    expect(adv.games).toBe(400);
  });

  it("con pocas partidas la ventaja se acerca a 0", () => {
    const r = rows([2, 5, 0], [5, 1000, 500]);
    const adv = matchupAdvantage(r, 2, { matchupPriorGames: 40 })!;
    // crudo ~0.5 pero con 5 partidas pesa 5/45
    expect(adv.advantage).toBeLessThan(0.06);
  });

  it("devuelve null si no hay fila para el candidato", () => {
    expect(matchupAdvantage(rows([5, 100, 50]), 99, { matchupPriorGames: 40 })).toBeNull();
  });
});

describe("recommendPick", () => {
  it("excluye héroes ya elegidos", () => {
    const recs = recommendPick(input({ allies: [2], enemies: [14] }));
    expect(recs.map((r) => r.heroId)).not.toContain(2);
    expect(recs.map((r) => r.heroId)).not.toContain(14);
  });

  it("prioriza al héroe con mejor matchup contra el enemigo", () => {
    // Pudge (enemigo) pierde mucho contra Juggernaut y gana contra Sniper.
    const enemyMatchups = new Map([[14, rows([8, 800, 280], [35, 800, 520], [1, 800, 400], [2, 800, 400], [5, 800, 400], [26, 800, 400], [111, 800, 400])]]);
    const recs = recommendPick(input({ enemies: [14], enemyMatchups, position: 1 }));
    expect(recs[0]!.name).toBe("Juggernaut");
    expect(recs.at(-1)!.name).toBe("Sniper");
    expect(recs[0]!.reasons.join(" ")).toContain("Bueno contra Pudge");
  });

  it("filtra por posición usando los roles", () => {
    const recs = recommendPick(input({ position: 5 }));
    for (const r of recs) expect(["Crystal Maiden", "Lion", "Oracle"]).toContain(r.name);
  });

  it("premia cubrir funciones que faltan (iniciación) y equilibrar daño", () => {
    // Equipo de 2 carries físicos: falta iniciación, control y daño mágico.
    const recs = recommendPick(input({ allies: [1, 8] }));
    const lion = recs.find((r) => r.name === "Lion")!;
    const sniper = recs.find((r) => r.name === "Sniper")!;
    expect(lion.score).toBeGreaterThan(sniper.score);
    expect(lion.covers).toContain("initiation");
    expect(lion.breakdown.damageBalance).toBeGreaterThan(0);
    expect(sniper.breakdown.damageBalance).toBeLessThan(0);
  });

  it("suma el bonus de pool", () => {
    const base = recommendPick(input({ position: 5 }));
    const withPool = recommendPick(input({ position: 5, pool: [111] }));
    const before = base.find((r) => r.heroId === 111)!.score;
    const after = withPool.find((r) => r.heroId === 111)!;
    expect(after.score - before).toBeCloseTo(DEFAULT_WEIGHTS.score.pool, 5);
    expect(after.reasons).toContain("Está en tu pool");
  });

  it("los pesos se pueden ajustar", () => {
    const w = mergeWeights({ score: { coverage: 0, damageBalance: 0, meta: 0, matchup: 0, pool: 5 } });
    const recs = recommendPick(input({ pool: [35], weights: w }));
    expect(recs[0]!.name).toBe("Sniper");
  });

  it("marca muestra baja cuando los matchups tienen pocas partidas", () => {
    const enemyMatchups = new Map([[14, rows([8, 20, 5], [35, 20, 10])]]);
    const recs = recommendPick(input({ enemies: [14], enemyMatchups, position: 1 }));
    expect(recs.find((r) => r.heroId === 8)!.lowSample).toBe(true);
  });
});

describe("positionFit", () => {
  it("pos 1 solo carries, pos 5 solo supports", () => {
    expect(positionFit(profile(HEROES.cm).hero, 1)).toBe(0);
    expect(positionFit(profile(HEROES.am).hero, 1)).toBe(1);
    expect(positionFit(profile(HEROES.cm).hero, 5)).toBe(1);
  });
  it("no recomienda supports puros para mid ni offlane", () => {
    expect(positionFit(profile(HEROES.lion).hero, 2)).toBe(0);
    expect(positionFit(profile(HEROES.lion).hero, 3)).toBe(0);
    expect(positionFit(profile(HEROES.sniper).hero, 2)).toBeGreaterThan(0);
    expect(positionFit(profile(HEROES.pudge).hero, 3)).toBeGreaterThan(0);
  });
});

describe("powerCurve", () => {
  const w = DEFAULT_WEIGHTS.powerCurve;
  it("detecta héroes de late", () => {
    const c = powerCurve(
      [
        { duration_bin: 900, games_played: 500, wins: 200 },
        { duration_bin: 2700, games_played: 500, wins: 300 },
      ],
      w,
    );
    expect(c.label).toBe("late");
    expect(c.delta).toBeCloseTo(0.2, 5);
  });
  it("sin suficientes partidas devuelve 'sin datos'", () => {
    expect(powerCurve([{ duration_bin: 900, games_played: 10, wins: 5 }], w).label).toBe("sin datos");
  });
});

describe("analyzeDraft", () => {
  it("lista funciones faltantes y genera alertas", () => {
    const allies = [profile(HEROES.am, physical), profile(HEROES.jugg, physical)];
    const enemies = [profile(HEROES.pudge, magical), profile(HEROES.lion, magical), profile(HEROES.cm, magical)];
    const curves = new Map<number, PowerCurve>([
      [1, { earlyWinrate: 0.45, lateWinrate: 0.55, delta: 0.1, label: "late", games: 1000 }],
      [14, { earlyWinrate: 0.55, lateWinrate: 0.45, delta: -0.1, label: "early", games: 1000 }],
    ]);
    const r = analyzeDraft(allies, enemies, curves, DEFAULT_WEIGHTS);
    expect(r.allies.missing).toContain("initiation");
    expect(r.allies.missing).toContain("magical");
    expect(r.enemies.covered).toContain("control");
    expect(r.allies.curveLabel).toBe("late");
    expect(r.enemies.curveLabel).toBe("early");
    expect(r.alerts.join(" ")).toMatch(/iniciación/);
    expect(r.alerts.join(" ")).toMatch(/Escalas mejor/);
  });
});

describe("recommendPick: cobertura", () => {
  it("si al equipo solo le falta push, la cobertura no domina el puntaje", () => {
    // Equipo que ya cubre casi todo salvo push.
    const allies = [2, 5, 26, 111];
    const recs = recommendPick(input({ allies }));
    const jugg = recs.find((r) => r.name === "Juggernaut")!;
    expect(jugg.covers).toContain("push");
    expect(jugg.breakdown.coverage).toBeLessThan(0.3);
  });
});
