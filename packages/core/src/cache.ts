import { DataUnavailableError } from "./errors";
import type { Storage } from "./storage/Storage";

/**
 * Caché con "respaldo ante fallos":
 *  1. Si hay un dato fresco (más nuevo que ttl y del parche actual) → se devuelve sin red.
 *  2. Si no, se pide a la API y se guarda con su parche y fecha.
 *  3. Si la API falla pero hay un dato viejo → se devuelve marcado como `stale`
 *     con un aviso de que puede estar desactualizado.
 *  4. Si la API falla y no hay nada → DataUnavailableError.
 */
export interface Cached<T> {
  data: T;
  patch: string;
  fetchedAt: number;
  source: "cache" | "network";
  stale: boolean;
  warning?: string;
}

export interface FetchOptions<T> {
  patch: string;
  ttlMs: number;
  fetcher: () => Promise<T>;
  /** Ignora el dato fresco y fuerza la petición. */
  force?: boolean;
  /** Si devuelve false, el dato no se guarda (p. ej. una partida aún sin parsear). */
  shouldStore?: (data: T) => boolean;
  /** Descripción para los mensajes ("estadísticas de héroes"). */
  label?: string;
}

export class DataCache {
  constructor(
    private readonly storage: Storage,
    private readonly now: () => number = Date.now,
  ) {}

  async getOrFetch<T>(key: string, opts: FetchOptions<T>): Promise<Cached<T>> {
    const cached = await this.storage.get<T>(key);
    const samePatch = cached && (cached.patch === opts.patch || cached.patch === "*");
    if (cached && samePatch && !opts.force && this.now() - cached.fetchedAt < opts.ttlMs) {
      return { data: cached.data, patch: cached.patch, fetchedAt: cached.fetchedAt, source: "cache", stale: false };
    }

    try {
      const data = await opts.fetcher();
      const fetchedAt = this.now();
      if (!opts.shouldStore || opts.shouldStore(data)) {
        await this.storage.set({ key, patch: opts.patch, fetchedAt, data });
      }
      return { data, patch: opts.patch, fetchedAt, source: "network", stale: false };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const label = opts.label ?? key;
      if (cached) {
        const date = new Date(cached.fetchedAt).toISOString().slice(0, 16).replace("T", " ");
        return {
          data: cached.data,
          patch: cached.patch,
          fetchedAt: cached.fetchedAt,
          source: "cache",
          stale: true,
          warning: `No se pudo actualizar ${label} (${reason}). Uso datos guardados del ${date} UTC (parche ${cached.patch}); pueden estar desactualizados.`,
        };
      }
      throw new DataUnavailableError(
        `No se pudo obtener ${label}: ${reason}. Todavía no hay una copia guardada; revisa tu conexión y vuelve a intentarlo.`,
      );
    }
  }
}
