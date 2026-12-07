/**
 * Prueba de humo: arranca el servidor MCP compilado (dist/index.js) como lo haría
 * Claude Code, lista las herramientas y llama a cada una con datos reales.
 * Usa una base de datos temporal para no tocar tu caché.
 *
 *   pnpm --filter @dota-coach/mcp-server smoke
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const db = join(mkdtempSync(join(tmpdir(), "dota-coach-")), "smoke.db");

async function pickProMatch(): Promise<{ id: number; hero: string }> {
  const pro = (await (await fetch("https://api.opendota.com/api/proMatches")).json()) as { match_id: number }[];
  const id = pro[0]!.match_id;
  const m = (await (await fetch(`https://api.opendota.com/api/matches/${id}`)).json()) as { players: { hero_id: number }[] };
  const heroes = (await (await fetch("https://raw.githubusercontent.com/odota/dotaconstants/master/build/heroes.json")).json()) as Record<string, { localized_name: string }>;
  return { id, hero: heroes[String(m.players[0]!.hero_id)]!.localized_name };
}

const client = new Client({ name: "smoke", version: "0.0.0" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [join(import.meta.dirname, "..", "dist", "index.js")],
    env: { ...process.env, DOTA_COACH_DB: db } as Record<string, string>,
    stderr: "inherit",
  }),
);

const { tools } = await client.listTools();
console.log(`Herramientas: ${tools.map((t) => t.name).join(", ")}\n`);

const match = await pickProMatch();
const calls: [string, Record<string, unknown>][] = [
  ["get_patch_info", {}],
  ["get_hero_stats", { hero: "am" }],
  ["get_matchups", { hero: "Pudge" }],
  ["recommend_pick", { allies: ["cm", "axe"], enemies: ["pa", "lion", "storm"], position: 2, my_pool: ["Puck", "Lina"] }],
  ["recommend_round", { positions: [3, 5] }],
  ["recommend_round", { allies: ["axe", "cm"], enemies: ["pa", "lion"], positions: [2, 1] }],
  ["recommend_round", { allies: ["axe", "cm", "sf", "jugg"], enemies: ["pa", "lion", "storm", "necro"], positions: [4] }],
  ["analyze_draft", { allies: ["cm", "axe", "sf"], enemies: ["pa", "lion", "storm"] }],
  ["suggest_build", { hero: "Juggernaut", enemies: ["pa", "lion", "storm", "necro", "riki"] }],
  ["review_match", { match_id: match.id, hero: match.hero }],
  ["get_hero_stats", { hero: "notahero" }],
];

let failed = 0;
for (const [name, args] of calls) {
  const t0 = Date.now();
  const res = await client.callTool({ name, arguments: args });
  const text = (res.content as { type: string; text: string }[]).map((c) => c.text).join("\n");
  console.log(`===== ${name} ${JSON.stringify(args)} (${Date.now() - t0} ms)${res.isError ? " [isError]" : ""}\n${text}\n`);
  if (res.isError && name !== "get_hero_stats") failed++;
}
await client.close();
if (failed) {
  console.error(`${failed} herramienta(s) fallaron`);
  process.exit(1);
}
