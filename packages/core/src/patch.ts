import type { PatchListItem, PatchNoteLine, PatchNotes } from "./api/types";
import type { ValvePatchClient } from "./api/valvePatches";
import type { Storage } from "./storage/Storage";

/**
 * Detección de parches.
 *
 * Al iniciar (y como máximo una vez cada `checkIntervalMs`, 6 h por defecto) se consulta
 * la lista de parches de Valve. Si la última versión es distinta de la guardada:
 *   - se borra de la caché todo lo del parche anterior (constantes, estadísticas...),
 *   - se guarda la versión nueva en la tabla meta.
 * Así la siguiente consulta vuelve a descargar todo ya para el parche nuevo.
 */
export const SIX_HOURS = 6 * 60 * 60 * 1000;

const META_PATCH = "current_patch";
const META_PATCH_TS = "current_patch_timestamp";
const META_CHECKED = "patch_checked_at";

export interface PatchState {
  patch: string;
  /** Fecha de publicación del parche (ms). */
  releasedAt: number;
  changed: boolean;
  /** Entradas de caché borradas por el cambio de parche. */
  invalidated: number;
  warning?: string;
}

export class PatchService {
  private inFlight: Promise<PatchState> | null = null;

  constructor(
    private readonly storage: Storage,
    private readonly valve: ValvePatchClient,
    private readonly opts: { checkIntervalMs?: number; now?: () => number } = {},
  ) {}

  private now() {
    return (this.opts.now ?? Date.now)();
  }

  /** Devuelve el parche vigente, consultando a Valve solo si toca (o si `force`). */
  ensureCurrent(force = false): Promise<PatchState> {
    // Si dos herramientas piden el parche a la vez, se hace una sola consulta.
    if (!this.inFlight) {
      this.inFlight = this.check(force).finally(() => {
        this.inFlight = null;
      });
    }
    return this.inFlight;
  }

  private async check(force: boolean): Promise<PatchState> {
    const stored = await this.storage.getMeta(META_PATCH);
    const storedTs = Number((await this.storage.getMeta(META_PATCH_TS)) ?? 0);
    const checkedAt = Number((await this.storage.getMeta(META_CHECKED)) ?? 0);
    const interval = this.opts.checkIntervalMs ?? SIX_HOURS;

    if (stored && !force && this.now() - checkedAt < interval) {
      return { patch: stored, releasedAt: storedTs, changed: false, invalidated: 0 };
    }

    let latest: PatchListItem;
    try {
      latest = latestPatch(await this.valve.list());
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      if (stored) {
        return {
          patch: stored,
          releasedAt: storedTs,
          changed: false,
          invalidated: 0,
          warning: `No se pudo comprobar si hay parche nuevo (${reason}); sigo con el ${stored}.`,
        };
      }
      throw new Error(`No se pudo obtener la lista de parches de Valve y no hay ninguno guardado: ${reason}`);
    }

    const releasedAt = latest.patch_timestamp * 1000;
    await this.storage.setMeta(META_CHECKED, String(this.now()));
    if (latest.patch_number === stored) {
      return { patch: stored, releasedAt, changed: false, invalidated: 0 };
    }

    const invalidated = await this.storage.deleteOtherPatches(latest.patch_number);
    await this.storage.setMeta(META_PATCH, latest.patch_number);
    await this.storage.setMeta(META_PATCH_TS, String(releasedAt));
    return { patch: latest.patch_number, releasedAt, changed: stored !== null, invalidated };
  }
}

export function latestPatch(list: PatchListItem[]): PatchListItem {
  const sorted = [...list].sort((a, b) => a.patch_timestamp - b.patch_timestamp);
  const last = sorted.at(-1);
  if (!last) throw new Error("La lista de parches está vacía");
  return last;
}

// ---------------------------------------------------------------------------
// Clasificación de cambios (buff / nerf)
// ---------------------------------------------------------------------------

/**
 * Heurística para saber si una línea de las notas (en español) es buff o nerf.
 *
 * Busca "de X a Y" y compara los números. Subir un valor suele ser bueno (daño,
 * duración...), salvo en estadísticas "negativas" como coste, enfriamiento o
 * tiempo de lanzamiento, donde se invierte el signo. Las palabras "aumentado" /
 * "reducido" sirven de respaldo cuando no hay números. Es una aproximación: las
 * notas son texto libre y algunas líneas son neutras o ambiguas.
 */
const NEGATIVE_STATS = [
  "coste",
  "costo",
  "maná",
  "enfriamiento",
  "reutilización",
  "recarga",
  "tiempo de lanzamiento",
  "punto de lanzamiento",
  "retraso",
  "penalización",
  "tiempo de reaparición",
  "intervalo",
  "precio",
];

export function classifyNote(note: string): -1 | 0 | 1 {
  const text = note.toLowerCase().replace(/<[^>]+>/g, "");
  const negative = NEGATIVE_STATS.some((w) => text.includes(w));
  let direction = 0;

  // "de 75 a 100", "de 10% a 12%", "de 10/20/30 a 15/25/35" (compara el primer valor de cada lado).
  const m = text.match(/\bde\s+(-?\d+(?:[.,]\d+)?)\S*\s+a\s+(-?\d+(?:[.,]\d+)?)/);
  if (m) {
    const a = toNumber(m[1] ?? "");
    const b = toNumber(m[2] ?? "");
    if (Number.isFinite(a) && Number.isFinite(b) && a !== b) direction = b > a ? 1 : -1;
  }
  if (direction === 0) {
    if (/\b(aumentad|incrementad|mejorad|ahora otorga|ahora también)/.test(text)) direction = 1;
    else if (/\b(reducid|disminuid|eliminad|ya no)/.test(text)) direction = -1;
  }
  return (negative ? -direction : direction) as -1 | 0 | 1;
}

function toNumber(s: string): number {
  return Number(s.replace(",", "."));
}

export type ChangeVerdict = "buff" | "nerf" | "mixto";

export interface ChangeNote {
  /** Habilidad o apartado al que pertenece ("Talentos", nombre de la habilidad...). */
  label: string | null;
  text: string;
  /** Clasificación de la línea: 1 buff, -1 nerf, 0 neutra/ambigua. */
  direction: -1 | 0 | 1;
}

export interface ChangeSummary {
  id: number;
  verdict: ChangeVerdict;
  /** Nº de líneas de cambio. */
  changes: number;
  score: number;
  notes: ChangeNote[];
}

type LabeledLine = PatchNoteLine & { label: string | null };

const clean = (s: string) => s.replace(/<[^>]+>/g, "").trim();

function verdictOf(lines: LabeledLine[], id: number): ChangeSummary {
  const notes: ChangeNote[] = lines.map((l) => ({ label: l.label, text: clean(l.note), direction: classifyNote(l.note) }));
  const score = notes.reduce((s, n) => s + n.direction, 0);
  const verdict: ChangeVerdict = score > 0 ? "buff" : score < 0 ? "nerf" : "mixto";
  return { id, verdict, changes: lines.length, score, notes };
}

/**
 * Resume un parche: qué héroes e ítems fueron buffeados, nerfeados o con cambios mixtos,
 * con sus líneas de cambio. `abilityName` traduce ids de habilidades a nombres.
 */
export function summarizePatchNotes(notes: PatchNotes, abilityName: (id: number) => string | null = () => null) {
  const tag = (lines: PatchNoteLine[] | undefined, label: string | null): LabeledLine[] =>
    (lines ?? []).map((l) => ({ ...l, label }));
  const abilityLines = (list?: { ability_id: number; ability_notes?: PatchNoteLine[] }[]) =>
    (list ?? []).flatMap((a) => tag(a.ability_notes, abilityName(a.ability_id)));

  const heroes = (notes.heroes ?? []).map((h) =>
    verdictOf(
      [
        ...tag(h.hero_notes, "General"),
        ...tag(h.talent_notes, "Talentos"),
        ...abilityLines(h.abilities),
        ...(h.subsections ?? []).flatMap((s) => [...tag(s.general_notes, null), ...abilityLines(s.abilities)]),
      ],
      h.hero_id,
    ),
  );
  const items = (notes.items ?? []).map((i) => verdictOf(tag(i.ability_notes, null), i.ability_id));
  const general = (notes.general_notes ?? []).map((g) => ({
    title: g.title ?? "",
    lines: (g.generic ?? []).map((l) => clean(l.note)),
  }));
  return { heroes, items, neutralItems: notes.neutral_items?.length ?? 0, general };
}
