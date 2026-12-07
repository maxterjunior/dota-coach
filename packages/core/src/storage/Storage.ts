/**
 * Interfaz de almacenamiento de la caché.
 *
 * "core" no sabe dónde se guardan los datos: el servidor MCP le pasa un adaptador
 * SQLite de Node, la app Tauri le pasará uno basado en tauri-plugin-sql y los tests
 * usan uno en memoria. Todos cumplen este contrato.
 */

/** Parche especial para datos que no dependen del parche (partidas, lista de parches...). */
export const ANY_PATCH = "*";

export interface CacheEntry<T = unknown> {
  key: string;
  /** Parche al que pertenece el dato, o ANY_PATCH. */
  patch: string;
  /** Momento en que se obtuvo de la API (ms desde epoch). */
  fetchedAt: number;
  data: T;
}

export interface Storage {
  get<T>(key: string): Promise<CacheEntry<T> | null>;
  set<T>(entry: CacheEntry<T>): Promise<void>;
  /** Borra todo lo que pertenece a un parche distinto de `patch` (excepto ANY_PATCH). Devuelve cuántas filas borró. */
  deleteOtherPatches(patch: string): Promise<number>;
  /** Borra las entradas cuya clave empieza por `prefix`. Sin prefijo, borra todas salvo ANY_PATCH. */
  clear(prefix?: string): Promise<number>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
}
