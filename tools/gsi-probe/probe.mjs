/**
 * Receptor de prueba de Game State Integration (GSI) de Dota 2.
 *
 * Solo escucha en 127.0.0.1, guarda cada mensaje distinto que manda el juego en
 * gsi-log/<fecha>.jsonl y muestra en consola el estado de la partida y lo que llega del
 * draft. Sirve para averiguar qué datos recibe un JUGADOR durante el draft (en especial,
 * si llegan los picks del equipo rival). No responde nada al juego ni lo modifica.
 *
 * Uso: node tools/gsi-probe/probe.mjs   (Ctrl+C para terminar y ver el resumen)
 */
import { createServer } from "node:http";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = 47001;
const TOKEN = "dota-coach-probe";
const dir = join(dirname(fileURLToPath(import.meta.url)), "gsi-log");
mkdirSync(dir, { recursive: true });
const file = join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);

let messages = 0;
let requests = 0;
let last = "";
let lastState = "";
let lastDraft = "";
const keysSeen = new Set();
const draftKeysSeen = new Set();
/** Por equipo (team2 = Radiant, team3 = Dire): ids de héroes vistos en picks y bans. */
const seen = { team2: { picks: new Set(), bans: new Set() }, team3: { picks: new Set(), bans: new Set() } };
let myTeam = null;

const time = () => new Date().toLocaleTimeString();

function summarizeDraft(d) {
  const parts = [];
  for (const team of ["team2", "team3"]) {
    const t = d[team];
    if (!t || typeof t !== "object") continue;
    const picks = [];
    const bans = [];
    for (const [k, v] of Object.entries(t)) {
      const m = /^(pick|ban)(\d+)_id$/.exec(k);
      if (!m || !v) continue;
      (m[1] === "pick" ? picks : bans).push(v);
      seen[team][m[1] === "pick" ? "picks" : "bans"].add(v);
    }
    const name = team === "team2" ? "Radiant" : "Dire";
    parts.push(`${name}${team === myTeam ? " (tu equipo)" : ""}: picks [${picks.join(", ")}] bans [${bans.join(", ")}]`);
  }
  return parts.join(" · ") || "(sin picks ni bans)";
}

function handle(body) {
  if (body === last) return; // el juego repite el mismo estado en cada heartbeat
  last = body;
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    console.log(`[${time()}] mensaje que no es JSON (${body.length} bytes)`);
    return;
  }
  messages++;
  appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...data }) + "\n");
  for (const k of Object.keys(data)) keysSeen.add(k);

  const team = data.player?.team_name;
  if (team) myTeam = team === "radiant" ? "team2" : team === "dire" ? "team3" : myTeam;

  const state = data.map?.game_state ?? "(sin map)";
  if (state !== lastState) {
    lastState = state;
    console.log(`[${time()}] estado: ${state}${team ? ` · tu equipo: ${team}` : ""}${data.hero?.id ? ` · tu héroe: ${data.hero.id}` : ""}`);
  }
  if (data.draft) {
    for (const k of Object.keys(data.draft)) draftKeysSeen.add(k);
    const s = summarizeDraft(data.draft);
    if (s !== lastDraft) {
      lastDraft = s;
      console.log(`[${time()}] draft: ${s}`);
    }
  }
}

const server = createServer((req, res) => {
  if (req.method !== "POST") {
    res.writeHead(405).end();
    return;
  }
  let body = "";
  req.setEncoding("utf8");
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    res.writeHead(200).end();
    if (++requests === 1) console.log(`[${time()}] el juego se conectó (primer mensaje: ${body.length} bytes)`);
    try {
      if (JSON.parse(body)?.auth?.token !== TOKEN) {
        console.log(`[${time()}] mensaje ignorado: no trae el token de nuestra config`);
        return;
      }
    } catch {
      console.log(`[${time()}] mensaje ignorado: no es JSON (${body.length} bytes)`);
      return;
    }
    handle(body);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Escuchando GSI en http://127.0.0.1:${PORT}/`);
  console.log(`Guardando en ${file}`);
  console.log("Abre Dota 2 y entra a una partida. Ctrl+C para terminar.\n");
});

process.on("SIGINT", () => {
  const enemy = myTeam === "team2" ? "team3" : myTeam === "team3" ? "team2" : null;
  console.log("\n--- Resumen ---");
  console.log(`Peticiones recibidas: ${requests} · mensajes distintos: ${messages}`);
  console.log(`Secciones recibidas: ${[...keysSeen].join(", ") || "ninguna"}`);
  console.log(`Campos del draft: ${[...draftKeysSeen].join(", ") || "no llegó la sección draft"}`);
  if (enemy) {
    console.log(`Picks del rival vistos: ${seen[enemy].picks.size} · bans del rival: ${seen[enemy].bans.size}`);
    console.log(`Picks de tu equipo vistos: ${seen[myTeam].picks.size}`);
  } else {
    console.log("No se supo tu equipo (no llegó player.team_name).");
  }
  console.log(`Log completo: ${file}`);
  process.exit(0);
});
