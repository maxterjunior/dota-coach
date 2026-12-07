import { describe, expect, it } from "vitest";
import type { MatchDetail, RecentMatch, StatsProvider } from "../src/api/types";
import { DotaCoach } from "../src/coach";
import { MemoryStorage } from "../src/storage/memory";
import { HEROES } from "./helpers";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

/** fetch falso: lista de parches de Valve y constantes mínimas de dotaconstants. */
const fetchStub = async (url: string) => {
  if (url.includes("patchnoteslist")) return json({ success: true, patches: [{ patch_number: "7.40", patch_name: "7.40", patch_timestamp: 1 }] });
  if (url.endsWith("/heroes.json")) return json(Object.fromEntries(Object.values(HEROES).map((h) => [String(h.id), h])));
  return json({});
};

/** Proveedor falso que cuenta las peticiones de matchups y duraciones. */
function fakeProvider(recent: RecentMatch[], matches: Record<number, number[]>) {
  const calls = { matchups: [] as number[], durations: [] as number[], match: 0 };
  const provider: StatsProvider = {
    name: "fake",
    getHeroStats: async () => [],
    getMatchups: async (id) => (calls.matchups.push(id), []),
    getDurations: async (id) => (calls.durations.push(id), []),
    getItemPopularity: async () => ({}) as never,
    getRecentMatches: async () => recent,
    getPlayer: async () => ({}) as never,
    getMatch: async (id) => {
      calls.match++;
      return { match_id: id, players: matches[id]!.map((hero_id) => ({ hero_id })) } as unknown as MatchDetail;
    },
  };
  return { provider, calls };
}

const recentOf = (...r: [number, number][]) => r.map(([match_id, hero_id]) => ({ match_id, hero_id }) as RecentMatch);

describe("prefetchRecentHeroes", () => {
  it("precarga matchups y duraciones de los héroes de las últimas 5 partidas, una sola vez", async () => {
    const recent = recentOf([1, 5], [2, 5], [3, 26], [4, 26], [5, 5], [6, 8]); // la 6 no entra
    const { provider, calls } = fakeProvider(recent, { 1: [5, 1, 14], 2: [5, 2], 3: [26, 1], 4: [26], 5: [5, 35], 6: [8, 111] });
    const storage = new MemoryStorage();
    const coach = new DotaCoach({ storage, fetch: fetchStub, provider, accountId: 123, httpOptions: { minIntervalMs: 0 } });

    expect(await coach.prefetchRecentHeroes()).toEqual({ heroes: 6, failed: 0 });
    expect(calls.matchups.sort((a, b) => a - b)).toEqual([1, 2, 5, 14, 26, 35]);
    expect(calls.durations).toHaveLength(6);
    expect(calls.match).toBe(5);

    // Una segunda precarga usa la caché: no pide nada de nuevo.
    await coach.prefetchRecentHeroes();
    expect(calls.matchups).toHaveLength(6);
    expect(calls.match).toBe(5);
  });

  it("sin account ID no hace nada, y se puede cancelar", async () => {
    const { provider, calls } = fakeProvider(recentOf([1, 5]), { 1: [5, 1] });
    const noAccount = new DotaCoach({ storage: new MemoryStorage(), fetch: fetchStub, provider, httpOptions: { minIntervalMs: 0 } });
    expect(await noAccount.prefetchRecentHeroes()).toEqual({ heroes: 0, failed: 0 });

    const ctrl = new AbortController();
    ctrl.abort();
    const coach = new DotaCoach({ storage: new MemoryStorage(), fetch: fetchStub, provider, accountId: 1, httpOptions: { minIntervalMs: 0 } });
    await coach.prefetchRecentHeroes({ signal: ctrl.signal });
    expect(calls.matchups).toHaveLength(0);
  });
});

describe("heroPositionFits", () => {
  it("sin STRATZ usa los roles: Crystal Maiden encaja de support y no de carry", async () => {
    const { provider } = fakeProvider([], {});
    const coach = new DotaCoach({ storage: new MemoryStorage(), fetch: fetchStub, provider, httpOptions: { minIntervalMs: 0 } });
    const { data } = await coach.heroPositionFits();
    expect(data[5]![0]).toBe(0);
    expect(data[5]![4]).toBe(1);
    expect(data[1]![0]).toBe(1);
  });
});
