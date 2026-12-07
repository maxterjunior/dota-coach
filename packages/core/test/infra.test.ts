import { describe, expect, it } from "vitest";
import { HttpClient } from "../src/api/http";
import { StratzClient } from "../src/api/stratz";
import { ValvePatchClient } from "../src/api/valvePatches";
import { DataCache } from "../src/cache";
import { DataUnavailableError, HeroNotFoundError, HttpError, NetworkError } from "../src/errors";
import { HeroIndex } from "../src/heroes";
import { classifyNote, PatchService } from "../src/patch";
import { MemoryStorage } from "../src/storage/memory";
import { ANY_PATCH } from "../src/storage/Storage";
import { HEROES } from "./helpers";

const noSleep = async () => {};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("HeroIndex", () => {
  const idx = new HeroIndex(Object.values(HEROES), { wr: "antimage", jug: "juggernaut" });
  it("resuelve nombre, nombre interno, alias de dotaconstants y alias propios", () => {
    expect(idx.resolve("Anti Mage").id).toBe(1);
    expect(idx.resolve("antimage").id).toBe(1);
    expect(idx.resolve("AM").id).toBe(1);
    expect(idx.resolve("cm").id).toBe(5);
    expect(idx.resolve("jug").id).toBe(8);
  });
  it("tolera erratas y prefijos", () => {
    expect(idx.resolve("pudgee").id).toBe(14);
    expect(idx.resolve("orac").id).toBe(111);
  });
  it("lanza error con sugerencias si no existe", () => {
    expect(() => idx.resolve("zzzzzz")).toThrow(HeroNotFoundError);
  });
});

describe("classifyNote", () => {
  it("subir daño es buff, subir coste es nerf", () => {
    expect(classifyNote("Daño aumentado de 100 a 120")).toBe(1);
    expect(classifyNote("Coste de maná aumentado de 100 a 120")).toBe(-1);
    expect(classifyNote("Tiempo de reutilización reducido de 20/18/16 a 18/16/14")).toBe(1);
    expect(classifyNote("Duración reducida de 3s a 2.5s")).toBe(-1);
    expect(classifyNote("Ahora también afecta a los creeps")).toBe(1);
  });
});

describe("DataCache", () => {
  it("usa la caché si está fresca y avisa si la API falla", async () => {
    let t = 1000;
    const storage = new MemoryStorage();
    const cache = new DataCache(storage, () => t);
    let calls = 0;
    const ok = async () => ++calls;
    expect((await cache.getOrFetch("k", { patch: "7.42", ttlMs: 100, fetcher: ok })).source).toBe("network");
    expect((await cache.getOrFetch("k", { patch: "7.42", ttlMs: 100, fetcher: ok })).source).toBe("cache");
    expect(calls).toBe(1);

    t += 500; // caducó
    const r = await cache.getOrFetch("k", {
      patch: "7.42",
      ttlMs: 100,
      fetcher: async () => {
        throw new Error("sin red");
      },
    });
    expect(r.stale).toBe(true);
    expect(r.data).toBe(1);
    expect(r.warning).toMatch(/desactualizados/);
  });

  it("sin caché y con la API caída lanza DataUnavailableError", async () => {
    const cache = new DataCache(new MemoryStorage());
    await expect(
      cache.getOrFetch("x", { patch: "p", ttlMs: 1, fetcher: () => Promise.reject(new Error("caída")) }),
    ).rejects.toBeInstanceOf(DataUnavailableError);
  });
});

describe("HttpClient", () => {
  it("los errores dicen el servidor y la causa, pero nunca la URL con la API key", async () => {
    const url = "https://api.opendota.com/api/heroStats?api_key=SECRETA";
    const forbidden = new HttpClient({ fetch: async () => json({}, 403), minIntervalMs: 0, sleep: noSleep });
    const e1 = (await forbidden.getJson(url).catch((e: unknown) => e)) as Error;
    expect(e1.message).toMatch(/api\.opendota\.com rechazó la petición/);
    expect(e1.message).not.toContain("SECRETA");
    expect((e1 as HttpError).url).not.toContain("SECRETA");

    const offline = new HttpClient({
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
      minIntervalMs: 0,
      retries: 0,
      sleep: noSleep,
    });
    const e2 = (await offline.getJson(url).catch((e: unknown) => e)) as Error;
    expect(e2).toBeInstanceOf(NetworkError);
    expect(e2.message).toMatch(/no hay conexión con api\.opendota\.com/);
  });
  it("reintenta ante 5xx y luego tiene éxito", async () => {
    let n = 0;
    const http = new HttpClient({
      fetch: async () => (++n < 3 ? json({}, 503) : json({ ok: true })),
      minIntervalMs: 0,
      sleep: noSleep,
    });
    expect(await http.getJson("u")).toEqual({ ok: true });
    expect(n).toBe(3);
  });
  it("no reintenta un 404", async () => {
    let n = 0;
    const http = new HttpClient({ fetch: async () => (n++, json({}, 404)), minIntervalMs: 0, sleep: noSleep });
    await expect(http.getJson("u")).rejects.toThrow(/404/);
    expect(n).toBe(1);
  });
});

describe("StratzClient", () => {
  it("manda el token y el User-Agent, y traduce las posiciones", async () => {
    let req: { url: string; init?: RequestInit } | undefined;
    const http = new HttpClient({
      fetch: async (url, init) => {
        req = { url, init };
        return json({ data: { heroStats: { stats: [{ heroId: 42, position: "POSITION_3", matchCount: 10, winCount: 6 }, { heroId: 42, position: "UNKNOWN", matchCount: 1, winCount: 0 }] } } });
      },
      minIntervalMs: 0,
      sleep: noSleep,
    });
    const rows = await new StratzClient(http, "tok").heroPositions();
    expect(rows).toEqual([{ heroId: 42, position: 3, matchCount: 10, winCount: 6 }]);
    expect(req!.init!.method).toBe("POST");
    const headers = req!.init!.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer tok");
    expect(headers["user-agent"]).toBe("STRATZ_API");
    expect(JSON.parse(req!.init!.body as string).query).toContain("groupByPosition: true");
  });
  it("un error de GraphQL (HTTP 200) se lanza como error", async () => {
    const http = new HttpClient({ fetch: async () => json({ errors: [{ message: "bad token" }] }), minIntervalMs: 0, sleep: noSleep });
    await expect(new StratzClient(http, "tok").heroPositions()).rejects.toThrow(/bad token/);
  });
  it("traduce la sinergia de un héroe con sus aliados", async () => {
    let body = "";
    const http = new HttpClient({
      fetch: async (_url, init) => {
        body = init!.body as string;
        return json({ data: { heroStats: { matchUp: [{ with: [{ heroId2: 80, synergy: 4.2, matchCount: 650, winCount: 360 }] }] } } });
      },
      minIntervalMs: 0,
      sleep: noSleep,
    });
    expect(await new StratzClient(http, "tok").heroSynergy(5)).toEqual([{ heroId: 5, withId: 80, synergy: 4.2, matchCount: 650, winCount: 360 }]);
    expect(JSON.parse(body).query).toContain("matchUp(heroId: 5");
  });
});

describe("PatchService", () => {
  const listOf = (...p: [string, number][]) =>
    json({ success: true, patches: p.map(([patch_number, patch_timestamp]) => ({ patch_number, patch_name: patch_number, patch_timestamp })) });

  it("detecta un parche nuevo, invalida la caché vieja y respeta el intervalo de 6 h", async () => {
    let t = 0;
    let latest = "7.42";
    let calls = 0;
    const http = new HttpClient({
      fetch: async () => (calls++, listOf(["7.41", 100], [latest, 200])),
      minIntervalMs: 0,
      sleep: noSleep,
    });
    const storage = new MemoryStorage();
    const svc = new PatchService(storage, new ValvePatchClient(http), { now: () => t });

    expect((await svc.ensureCurrent()).patch).toBe("7.42");
    await storage.set({ key: "od:heroStats", patch: "7.42", fetchedAt: 0, data: 1 });
    await storage.set({ key: "od:match:1", patch: ANY_PATCH, fetchedAt: 0, data: 1 });

    latest = "7.42a";
    t += 60_000; // 1 minuto: no vuelve a consultar
    expect((await svc.ensureCurrent()).patch).toBe("7.42");
    expect(calls).toBe(1);

    t += 7 * 3600_000; // pasaron 6 h
    const s = await svc.ensureCurrent();
    expect(s.patch).toBe("7.42a");
    expect(s.changed).toBe(true);
    expect(await storage.get("od:heroStats")).toBeNull();
    expect(await storage.get("od:match:1")).not.toBeNull(); // las partidas no dependen del parche
  });
});

describe("cuenta de Steam", async () => {
  const { parseAccountId, rankName } = await import("../src/account");
  it("acepta account ID, SteamID64 y URLs", () => {
    expect(parseAccountId("86745912")).toBe(86745912);
    expect(parseAccountId("76561198047011640")).toBe(86745912);
    expect(parseAccountId("https://www.opendota.com/players/86745912/matches")).toBe(86745912);
    expect(parseAccountId("hola")).toBeNull();
  });
  it("traduce la medalla", () => {
    expect(rankName(54)).toBe("Leyenda 4");
    expect(rankName(80, 120)).toBe("Inmortal #120");
    expect(rankName(null)).toBeNull();
  });
});

describe("summarizePatchNotes", async () => {
  const { summarizePatchNotes } = await import("../src/patch");
  it("guarda las líneas con el nombre de la habilidad y su dirección", () => {
    const s = summarizePatchNotes(
      {
        patch_number: "7.99",
        patch_name: "7.99",
        patch_timestamp: 0,
        heroes: [{ hero_id: 1, abilities: [{ ability_id: 5004, ability_notes: [{ note: "Daño aumentado de 10 a 20" }] }] }],
      },
      (id) => (id === 5004 ? "Blink" : null),
    );
    expect(s.heroes[0]!.verdict).toBe("buff");
    expect(s.heroes[0]!.notes[0]).toEqual({ label: "Blink", text: "Daño aumentado de 10 a 20", direction: 1 });
  });
});
