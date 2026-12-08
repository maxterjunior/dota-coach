import type { BuildSuggestion } from "./build";

/**
 * Ayudas para el panel en vivo, a partir de los datos de TU héroe que manda el juego
 * por Game State Integration (oro, ítems, reloj). Funciones puras: la interfaz las llama
 * cada vez que cambia el estado.
 *
 *  - nextItems: qué comprar ahora, siguiendo la build del héroe (situacionales contra el
 *    draft rival primero, luego early → mid → late) y descontando los componentes que ya
 *    tienes.
 *  - upcomingTimers: runas, stackeo, loto y día/noche que vienen en el próximo minuto.
 */

/** Precio y componentes de los ítems que puede sugerir el plan. */
export type ItemParts = Record<string, { name?: string; cost: number | null; components: string[]; img?: string }>;

export interface LiveItemPlan {
  build: BuildSuggestion;
  parts: ItemParts;
}

export interface NextItem {
  key: string;
  name: string;
  img?: string;
  cost: number;
  /** Oro que falta, descontando los componentes que ya tienes. */
  remaining: number;
  /** Te alcanza ya. */
  affordable: boolean;
  /** Por qué conviene (situacionales) o de qué fase sale. */
  why: string;
}

/**
 * Hasta `limit` ítems a comprar en orden, sin los que ya tienes.
 *  - "build": la build habitual del héroe (early → mid → late).
 *  - "situational": los que responden al draft rival.
 */
export function nextItems(plan: LiveItemPlan, owned: string[], gold: number, from: "build" | "situational" = "build", limit = 2): NextItem[] {
  const have = new Set(owned);
  const { build, parts } = plan;
  const candidates: { key: string; name: string; img?: string; why: string }[] =
    from === "situational"
      ? build.situational.map((s) => ({ key: s.key, name: s.name, why: s.reasons[0] ?? "Contra el draft rival" }))
      : [
          ...build.phases.early.map((i) => ({ key: i.key, name: i.name, img: i.img, why: "Ítem early más comprado" })),
          ...build.phases.mid.map((i) => ({ key: i.key, name: i.name, img: i.img, why: "Ítem núcleo más comprado" })),
          ...build.phases.late.map((i) => ({ key: i.key, name: i.name, img: i.img, why: "Ítem de late más comprado" })),
        ];
  // Un componente de otro ítem de la lista (Ring of Health de Battle Fury) no se sugiere
  // suelto: se sugiere el ítem grande, con el descuento de las partes que ya tengas.
  const bigger = new Set(candidates.flatMap((c) => parts[c.key]?.components ?? []));
  const out: NextItem[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    if (seen.has(c.key) || have.has(c.key) || bigger.has(c.key)) continue;
    seen.add(c.key);
    const p = parts[c.key];
    if (!p?.cost) continue;
    // Si ya tienes un ítem que se arma con este (p. ej. tienes BKB y el candidato es
    // Ogre Axe), no tiene sentido sugerirlo.
    if (owned.some((o) => parts[o]?.components.includes(c.key))) continue;
    const pool = [...owned];
    let discount = 0;
    for (const comp of p.components) {
      const i = pool.indexOf(comp);
      if (i < 0) continue;
      pool.splice(i, 1);
      discount += parts[comp]?.cost ?? 0;
    }
    const remaining = Math.max(0, p.cost - discount - gold);
    out.push({ ...c, img: c.img ?? p.img, cost: p.cost, remaining, affordable: remaining === 0, why: c.why });
    if (out.length >= limit) break;
  }
  return out;
}

export interface TimerEvent {
  id: string;
  label: string;
  /** Segundo del reloj de la partida en que ocurre. */
  at: number;
  /** Segundos que faltan. */
  inSec: number;
  hint?: string;
}

/**
 * Eventos con horario fijo (reloj de la partida, en segundos). Si cambian con un
 * parche, se ajustan aquí.
 */
const TIMERS: { id: string; label: string; first: number; every: number; lead?: number; hint?: string }[] = [
  { id: "power", label: "Runa de poder", first: 6 * 60, every: 2 * 60, hint: "Río, lado de Radiant o de Dire" },
  { id: "bounty", label: "Runas de recompensa", first: 0, every: 3 * 60 },
  { id: "wisdom", label: "Runas de sabiduría", first: 7 * 60, every: 7 * 60, hint: "En la jungla de cada equipo, junto al borde" },
  { id: "lotus", label: "Lotos", first: 3 * 60, every: 3 * 60 },
  { id: "daynight", label: "Cambio día/noche", first: 5 * 60, every: 5 * 60 },
  // Los campamentos neutrales reaparecen en cada minuto exacto: se stackean tirando a los
  // creeps fuera de su zona hacia el segundo :53-:55.
  { id: "stack", label: "Stackear campamento", first: 60 + 53, every: 60, lead: 15, hint: "Tira del campamento entre :53 y :55" },
];

/** Eventos de los próximos `window` segundos, del más cercano al más lejano. */
export function upcomingTimers(clock: number, window = 60): TimerEvent[] {
  const out: TimerEvent[] = [];
  for (const t of TIMERS) {
    const n = clock <= t.first ? 0 : Math.ceil((clock - t.first) / t.every);
    const at = t.first + n * t.every;
    const inSec = at - clock;
    if (inSec > (t.lead ?? window)) continue;
    // El día y la noche se alternan cada 5 minutos: 5:00 noche, 10:00 día…
    const label = t.id === "daynight" ? ((at / t.every) % 2 === 1 ? "Llega la noche" : "Llega el día") : t.label;
    out.push({ id: t.id, label, at, inSec, hint: t.hint });
  }
  return out.sort((a, b) => a.inSec - b.inSec);
}
