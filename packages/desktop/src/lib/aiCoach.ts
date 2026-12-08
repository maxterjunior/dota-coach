import Anthropic from "@anthropic-ai/sdk";
import type { NextItem, TimerEvent } from "@dota-coach/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

/**
 * Consejo en vivo de Claude para el panel En vivo.
 *
 * Se le manda un resumen de lo que la app ya sabe: tu héroe y su estado (por Game State
 * Integration), el draft que marcaste, los ítems sugeridos y los eventos que vienen.
 * Claude no ve nada más del juego (ni al rival), así que el prompt le pide no inventar.
 *
 * La API key es la tuya (Ajustes → API key de Anthropic) y queda en config.json en tu PC.
 * Las peticiones salen por el plugin HTTP de Tauri, como el resto.
 */
export const COACH_MODEL = "claude-opus-5-5";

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
  ].join("\n");
}

let client: { key: string; anthropic: Anthropic } | null = null;
function clientFor(apiKey: string): Anthropic {
  if (client?.key !== apiKey) {
    client = {
      key: apiKey,
      anthropic: new Anthropic({
        apiKey,
        // Es una app de escritorio: la key es del propio usuario y no sale de su PC.
        dangerouslyAllowBrowser: true,
        fetch: (url, init) => tauriFetch(url, init),
        maxRetries: 1,
        timeout: 60_000,
      }),
    };
  }
  return client.anthropic;
}

/** Pide un consejo corto. Lanza un Error con un mensaje para mostrar si falla. */
export async function askCoach(apiKey: string, input: CoachInput): Promise<string> {
  try {
    const response = await clientFor(apiKey).beta.messages.create({
      model: COACH_MODEL,
      max_tokens: 4000,
      // Consejo corto que tiene que llegar rápido: esfuerzo bajo.
      output_config: { effort: "low" },
      // Si el modelo declina por error, la API reintenta con el modelo de respaldo.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content: buildCoachPrompt(input) }],
    });
    if (response.stop_reason === "refusal") throw new Error("Claude no quiso responder esta vez. Prueba de nuevo.");
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!text) throw new Error("Claude no devolvió un consejo. Prueba de nuevo.");
    return text;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("La API key de Anthropic no es válida: revísala en Ajustes.");
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error("Tu API key de Anthropic no tiene permiso para usar este modelo.");
    if (e instanceof Anthropic.RateLimitError) throw new Error("Anthropic está limitando las peticiones: espera un momento.");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("No se pudo conectar con Anthropic: revisa tu conexión.");
    if (e instanceof Anthropic.APIError) throw new Error(`Error de Anthropic (${e.status ?? "sin código"}). Prueba de nuevo.`);
    throw e;
  }
}
