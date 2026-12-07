import { describe, expect, it } from "vitest";
import { analyzeDraft } from "../src/recommender/analyzeDraft";
import { matchupAdvantage, recommendPick, synergyWith, type RecommendInput } from "../src/recommender/recommendPick";
import { buildPositionShares, powerCurve, positionFit, type PowerCurve } from "../src/recommender/roles";
import type { HeroPositionRow } from "../src/api/stratz";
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

/** Filas de STRATZ: [heroId, partidas en pos 1..5]. */
function positionRows(...r: [number, number[]][]): HeroPositionRow[] {
  return r.flatMap(([heroId, games]) => games.map((matchCount, i) => ({ heroId, position: i + 1, matchCount, winCount: matchCount / 2 })));
}
// Proporciones parecidas a las reales de STRATZ.
const STRATZ_ROWS = positionRows(
  [42, [2910, 250, 6640, 140, 60]], // Wraith King: pos 5 = 0,6 %
  [5, [30, 140, 40, 2880, 6910]], // Crystal Maiden
  [25, [340, 6910, 170, 1620, 960]], // Lina
);

describe("positionFit con datos de STRATZ", () => {
  const shares = buildPositionShares(STRATZ_ROWS);
  const wk = profile(HEROES.wk).hero;

  it("no recomienda a Wraith King de pos 5 aunque tenga el rol Support", () => {
    expect(positionFit(wk, 5, shares)).toBe(0);
    expect(positionFit(wk, 4, shares)).toBe(0);
    expect(positionFit(wk, 3, shares)).toBe(1);
    expect(positionFit(wk, 1, shares)).toBe(1);
  });
  it("es proporcional entre minShare y fullShare", () => {
    expect(positionFit(profile(HEROES.cm).hero, 5, shares)).toBe(1);
    // Lina pos 4: 1620 / 10000 = 0,162 → 0,162 / 0,25
    expect(positionFit(profile(HEROES.lina).hero, 4, shares)).toBeCloseTo(0.648);
  });
  it("con pocas partidas usa los roles", () => {
    const few = buildPositionShares(positionRows([42, [10, 0, 10, 0, 0]]));
    expect(few.has(42)).toBe(false);
    expect(positionFit(profile(HEROES.cm).hero, 5, few)).toBe(1);
  });
  it("recommendPick descarta a Wraith King de pos 5", () => {
    const all = [...profiles, profile(HEROES.wk)];
    const recs = recommendPick(input({ profiles: all, position: 5, positionShares: shares }));
    expect(recs.some((r) => r.heroId === 42)).toBe(false);
    expect(recs.some((r) => r.heroId === 5)).toBe(true);
  });
});

describe("positionFit sin STRATZ (data/positions.json)", () => {
  it("corrige a los héroes con roles engañosos", () => {
    expect(positionFit(profile(HEROES.wk).hero, 5)).toBe(0);
    expect(positionFit(profile(HEROES.wk).hero, 4)).toBe(0);
    expect(positionFit(profile(HEROES.lina).hero, 4)).toBe(0.5);
    expect(positionFit(profile(HEROES.lina).hero, 5)).toBe(0.3);
  });
  it("las posiciones que no están en la lista usan los roles", () => {
    expect(positionFit(profile(HEROES.wk).hero, 1)).toBe(1);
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

describe("recommendPick con posiciones libres", () => {
  it("sin posición propia, solo recomienda héroes que encajan en alguna posición libre", () => {
    // Libres: 4 y 5 (supports). Anti-Mage, Sniper y Juggernaut no encajan.
    const recs = recommendPick(input({ openPositions: [4, 5] }));
    const ids = recs.map((r) => r.heroId);
    expect(ids).toContain(5); // Crystal Maiden
    expect(ids).not.toContain(1); // Anti-Mage
    expect(ids).not.toContain(35); // Sniper
    expect(recs.every((r) => r.position === 4 || r.position === 5)).toBe(true);
  });

  it("indica la posición libre en la que mejor encaja cada héroe", () => {
    const recs = recommendPick(input({ openPositions: [1, 5] }));
    expect(recs.find((r) => r.heroId === 1)?.position).toBe(1);
    expect(recs.find((r) => r.heroId === 5)?.position).toBe(5);
  });

  it("la posición propia manda sobre las libres", () => {
    const recs = recommendPick(input({ position: 1, openPositions: [4, 5] }));
    expect(recs.map((r) => r.heroId)).toContain(1);
    expect(recs.every((r) => r.position === 1)).toBe(true);
  });
});

describe("sinergia con aliados (STRATZ)", () => {
  const syn = (heroId: number, ...r: [number, number, number][]) =>
    r.map(([withId, synergy, matchCount]) => ({ heroId, withId, synergy, matchCount, winCount: 0 }));

  it("synergyWith encoge la sinergia según la muestra", () => {
    const s = synergyWith(syn(14, [5, 4, 200]), 5, { synergyPriorGames: 200 })!;
    expect(s.synergy).toBeCloseTo(0.02, 6); // 4 pp · 200/400
    expect(synergyWith(syn(14, [5, 4, 200]), 99, { synergyPriorGames: 200 })).toBeNull();
  });

  it("sube al héroe que combina bien con el aliado y lo explica", () => {
    // Aliado: Pudge (14). Con Crystal Maiden gana +6 pp; con Lion −4 pp.
    const allySynergy = new Map([[14, syn(14, [5, 6, 5000], [26, -4, 5000])]]);
    const base = recommendPick(input({ allies: [14], position: 5 }));
    const recs = recommendPick(input({ allies: [14], position: 5, allySynergy }));
    const cm = recs.find((r) => r.heroId === 5)!;
    const lion = recs.find((r) => r.heroId === 26)!;
    expect(cm.breakdown.synergy).toBeGreaterThan(0);
    expect(lion.breakdown.synergy).toBeLessThan(0);
    expect(cm.score).toBeGreaterThan(base.find((r) => r.heroId === 5)!.score);
    expect(cm.reasons.some((x) => x.includes("Combina bien con Pudge"))).toBe(true);
    expect(lion.reasons.some((x) => x.includes("combina mal con Pudge"))).toBe(true);
  });

  it("sin datos de sinergia, el componente vale 0", () => {
    const recs = recommendPick(input({ allies: [14] }));
    expect(recs.every((r) => r.breakdown.synergy === 0 && r.synergies.length === 0)).toBe(true);
  });
});
