import { invoke } from "@tauri-apps/api/core";
import type { NextItem, TimerEvent } from "@dota-coach/core";

/**
 * Consejo en vivo para el panel En vivo, con TU Claude Code (sin API key): la app lanza
 * `claude -p` sin herramientas ni MCP (src-tauri/src/claude_code.rs), con la sesión con la
 * que ya iniciaste en Claude Code.
 *
 * Se le manda un resumen de lo que la app ya sabe: tu héroe y su estado (por Game State
 * Integration), el draft que marcaste, los ítems sugeridos y los eventos que vienen.
 * Claude no ve nada más del juego (ni al rival), así que el prompt le pide no inventar.
 */
export interface CoachInput {
  patch: string | null;
  clock: number;
  phase: string;
  daytime: boolean | null;
  hero: string;
  position: number | null;
  level: number | null;
  alive: boolean | null;
  gold: number | null;
  kda: [number, number, number];
  lastHits: number | null;
  gpm: number | null;
  xpm: number | null;
  items: string[];
  allies: string[];
  enemies: string[];
  nextCore: NextItem[];
  nextCounter: NextItem[];
  timers: TimerEvent[];
  /** Ítems que ya no existen en el parche actual: Claude no debe recomendarlos. */
  removedItems: string[];
}

const SYSTEM = `Eres un coach de Dota 2 que acompaña a un jugador durante su partida, desde una segunda pantalla.
Recibes un resumen de su estado actual. Solo conoces lo que está en ese resumen: no sabes dónde están los rivales, ni sus ítems, ni su vida, ni el estado de las torres.

Responde en español, con 2 o 3 acciones concretas para los próximos 2-3 minutos, en viñetas cortas (máximo 15 palabras cada una). Prioriza lo accionable ya: qué comprar con el oro que tiene, a qué evento ir (runas, stackeo, noche), cómo jugar según su héroe, su posición y el draft rival. Sin introducción ni cierre, sin títulos.
Si algo depende de información que no tienes (por ejemplo, si un rival está muerto), dilo como condición ("si…") en vez de suponerlo.`;

const mmss = (sec: number) => `${sec < 0 ? "-" : ""}${Math.floor(Math.abs(sec) / 60)}:${String(Math.abs(sec) % 60).padStart(2, "0")}`;

/** Texto que recibe Claude con el estado de la partida. */
export function buildCoachPrompt(i: CoachInput): string {
  const item = (x: NextItem) => `${x.name} (${x.affordable ? "le alcanza" : `faltan ${x.remaining} de oro`}; ${x.why})`;
  return [
    `Parche ${i.patch ?? "desconocido"}. Reloj ${mmss(i.clock)} (${i.phase}), ${i.daytime === false ? "de noche" : "de día"}.`,
    `Su héroe: ${i.hero}${i.position ? `, posición ${i.position}` : ""}. Nivel ${i.level ?? "?"}${i.alive === false ? ", ahora muerto" : ""}.`,
    `Oro ${i.gold ?? "?"} · KDA ${i.kda.join("/")} · last hits ${i.lastHits ?? "?"} · GPM ${i.gpm ?? "?"} · XPM ${i.xpm ?? "?"}.`,
    `Ítems: ${i.items.length ? i.items.join(", ") : "ninguno"}.`,
    `Aliados: ${i.allies.length ? i.allies.join(", ") : "no marcados"}. Rivales: ${i.enemies.length ? i.enemies.join(", ") : "no marcados"}.`,
    `Siguientes ítems de la build: ${i.nextCore.map(item).join("; ") || "—"}.`,
    `Ítems contra el draft rival: ${i.nextCounter.map(item).join("; ") || "—"}.`,
    `Próximos eventos: ${i.timers.map((t) => `${t.label} en ${t.inSec}s`).join("; ") || "ninguno en el próximo minuto"}.`,
    i.removedItems.length ? `Ítems que ya NO existen en este parche (no los recomiendes): ${i.removedItems.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface CoachReply {
  text: string;
  /** Modelo que respondió (el que tengas por defecto en Claude Code). */
  model: string | null;
  durationMs: number | null;
}

/** Pide un consejo a Claude Code. Lanza un Error con un mensaje para mostrar si falla. */
export async function askCoach(input: CoachInput): Promise<CoachReply> {
  try {
    return await invoke<CoachReply>("ask_claude_code", { system: SYSTEM, prompt: buildCoachPrompt(input) });
  } catch (e) {
    throw new Error(typeof e === "string" ? e : e instanceof Error ? e.message : String(e));
  }
}

/** Un mensaje del chat del panel En vivo: un consejo de Claude o una pregunta tuya. */
export interface ChatMessage {
  role: "coach" | "user";
  text: string;
  /** Reloj de la partida cuando se escribió. */
  clock: number;
}

/** Cuántos mensajes previos se reenvían a Claude en cada pregunta (cada llamada es nueva). */
export const HISTORY_LIMIT = 12;

const CHAT_SYSTEM = `Eres un coach de Dota 2 que acompaña a un jugador durante su partida, desde una segunda pantalla.
Recibes un resumen de su estado actual, la conversación que llevan y una pregunta suya sobre tus consejos. Solo conoces lo que está en ese resumen: no sabes dónde están los rivales, ni sus ítems, ni su vida, ni el estado de las torres.

Responde en español a la pregunta, directo y breve (máximo 80 palabras): el jugador está jugando y lee de reojo. Explica el porqué cuando te lo pida y ajusta el consejo si te cuenta algo nuevo de la partida. Sin introducción ni cierre.
Si la respuesta depende de información que no tienes, dilo como condición ("si…") o pregúntale en una línea.`;

/** Texto que recibe Claude para responder una pregunta del chat. */
export function buildChatPrompt(input: CoachInput, history: ChatMessage[], question: string): string {
  const past = history
    .slice(-HISTORY_LIMIT)
    .map((m) => `[${mmss(m.clock)}] ${m.role === "coach" ? "Coach" : "Jugador"}: ${m.text}`)
    .join("\n");
  return [
    "Estado actual de la partida:",
    buildCoachPrompt(input),
    "",
    "Conversación hasta ahora (la más antigua primero):",
    past || "(todavía nada)",
    "",
    `Pregunta del jugador ahora [${mmss(input.clock)}]: ${question.trim()}`,
  ].join("\n");
}

/** Responde una pregunta del chat con Claude Code. Lanza un Error con un mensaje para mostrar si falla. */
export async function askChat(input: CoachInput, history: ChatMessage[], question: string): Promise<CoachReply> {
  try {
    return await invoke<CoachReply>("ask_claude_code", { system: CHAT_SYSTEM, prompt: buildChatPrompt(input, history, question) });
  } catch (e) {
    throw new Error(typeof e === "string" ? e : e instanceof Error ? e.message : String(e));
  }
}
