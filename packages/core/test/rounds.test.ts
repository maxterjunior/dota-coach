import { describe, expect, it } from "vitest";
import type { Vulnerability } from "../src/recommender/recommendPick";
import { picksLeftInRound, recommendRound, roundFromAllies, vulnerability } from "../src/recommender/rounds";
import { DEFAULT_WEIGHTS } from "../src/recommender/weights";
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
const base = { profiles, stats: new Map(), enemyMatchups: new Map(), allies: [], enemies: [], weights: DEFAULT_WEIGHTS };

describe("roundFromAllies", () => {
  it("2-2-1: 0-1 aliados ⇒ ronda 1, 2-3 ⇒ ronda 2, 4 ⇒ ronda 3", () => {
    expect([0, 1, 2, 3, 4].map(roundFromAllies)).toEqual([1, 1, 2, 2, 3]);
  });
  it("si ya elegiste uno de la pareja, en la ronda falta 1 pick", () => {
    expect([0, 1, 2, 3, 4, 5].map(picksLeftInRound)).toEqual([2, 1, 2, 1, 1, 0]);
  });
});

describe("vulnerability", () => {
  it("promedia los peores matchups ponderados por muestra", () => {
    // Las filas son del propio héroe: wins = sus victorias contra hero_id.
    const v = vulnerability(rows([1, 1000, 300], [2, 1000, 500], [5, 1000, 700]), { matchupPriorGames: 40, minMatchupGames: 15, vulnerabilityWorstN: 1 }, String)!;
    expect(v.worst[0]!.heroId).toBe(1);
    expect(v.value).toBeLessThan(-0.15);
  });
});

describe("recommendRound", () => {
  it("en la ronda 1 premia a los héroes difíciles de counterear", () => {
    const safety = new Map<number, Vulnerability>([
      [1, { value: -0.1, worst: [{ heroId: 14, name: "Pudge", advantage: -0.1 }] }], // Anti-Mage: muchos counters
      [8, { value: -0.01, worst: [] }], // Juggernaut: seguro
      [35, { value: -0.05, worst: [] }],
    ]);
    const r = recommendRound({ ...base, positions: [1], round: 1, safety });
    const jugg = r.suggestions.find((s) => s.picks[0]!.rec.name === "Juggernaut")!;
    const am = r.suggestions.find((s) => s.picks[0]!.rec.name === "Antimage")!;
    expect(jugg.score).toBeGreaterThan(am.score);
    expect(am.reasons.join(" ")).toMatch(/counters claros/);
  });

  it("en el last pick la seguridad no cuenta y manda el counter", () => {
    const safety = new Map<number, Vulnerability>([[8, { value: -0.2, worst: [] }]]);
    const enemyMatchups = new Map([[14, rows([8, 800, 250], [35, 800, 450], [1, 800, 400])]]);
    const r = recommendRound({ ...base, allies: [2, 5, 26, 111], enemies: [14], enemyMatchups, positions: [1], round: 3, safety });
    expect(r.suggestions[0]!.picks[0]!.rec.name).toBe("Juggernaut");
    expect(r.suggestions[0]!.picks[0]!.rec.breakdown.safety).toBe(0);
  });

  it("arma parejas sin repetir héroe y con cobertura conjunta", () => {
    const r = recommendRound({ ...base, positions: [3, 5], round: 1 });
    expect(r.suggestions.length).toBeGreaterThan(0);
    for (const s of r.suggestions) {
      expect(s.picks).toHaveLength(2);
      expect(s.picks[0]!.rec.heroId).not.toBe(s.picks[1]!.rec.heroId);
      expect(s.picks.map((p) => p.position)).toEqual([3, 5]);
    }
    expect(r.byPosition.map((b) => b.position)).toEqual([3, 5]);
    const keys = r.suggestions.map((x) => x.picks.map((p) => p.rec.heroId).sort().join("-"));
    expect(new Set(keys).size).toBe(keys.length);
    // Ordenadas de mayor a menor
    const scores = r.suggestions.map((s) => s.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });
});
