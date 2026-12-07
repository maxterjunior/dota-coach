import Database from "@tauri-apps/plugin-sql";
import { ANY_PATCH, type CacheEntry, type Storage } from "@dota-coach/core";

/**
 * Adaptador de Storage para la app de escritorio, con tauri-plugin-sql.
 * Usa el MISMO archivo cache.db y el mismo esquema que el servidor MCP
 * (packages/mcp-server/src/storage/sqliteNode.ts), así comparten la caché.
 */
export class TauriSqlStorage implements Storage {
  private constructor(private readonly db: Database) {}

  /**
   * Abre la base una sola vez por ruta. Si se abre dos veces en paralelo (React StrictMode
   * ejecuta los efectos dos veces en desarrollo; también al guardar ajustes), los PRAGMA y
   * CREATE TABLE simultáneos chocan y SQLite responde "database is locked".
   */
  static open(path: string): Promise<TauriSqlStorage> {
    let opening = TauriSqlStorage.opened.get(path);
    if (!opening) {
      opening = TauriSqlStorage.doOpen(path);
      opening.catch(() => TauriSqlStorage.opened.delete(path)); // si falla, se puede reintentar
      TauriSqlStorage.opened.set(path, opening);
    }
    return opening;
  }

  private static readonly opened = new Map<string, Promise<TauriSqlStorage>>();

  private static async doOpen(path: string): Promise<TauriSqlStorage> {
    const db = await Database.load(`sqlite:${path}`);
    // busy_timeout primero, para que el cambio a WAL también espere si la base está ocupada.
    await db.execute("PRAGMA busy_timeout = 5000");
    // WAL: el servidor MCP y la app pueden usar la base a la vez.
    await db.execute("PRAGMA journal_mode = WAL");
    await db.execute(
      "CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, patch TEXT NOT NULL, fetched_at INTEGER NOT NULL, data TEXT NOT NULL)",
    );
    await db.execute("CREATE INDEX IF NOT EXISTS cache_patch ON cache(patch)");
    await db.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    return new TauriSqlStorage(db);
  }

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    const rows = await this.db.select<{ key: string; patch: string; fetched_at: number; data: string }[]>(
      "SELECT key, patch, fetched_at, data FROM cache WHERE key = $1",
      [key],
    );
    const row = rows[0];
    if (!row) return null;
    return { key: row.key, patch: row.patch, fetchedAt: Number(row.fetched_at), data: JSON.parse(row.data) as T };
  }

  async set<T>(e: CacheEntry<T>): Promise<void> {
    await this.db.execute(
      `INSERT INTO cache (key, patch, fetched_at, data) VALUES ($1, $2, $3, $4)
       ON CONFLICT(key) DO UPDATE SET patch = excluded.patch, fetched_at = excluded.fetched_at, data = excluded.data`,
      [e.key, e.patch, e.fetchedAt, JSON.stringify(e.data)],
    );
  }

  async deleteOtherPatches(patch: string): Promise<number> {
    const r = await this.db.execute("DELETE FROM cache WHERE patch <> $1 AND patch <> $2", [patch, ANY_PATCH]);
    return r.rowsAffected;
  }

  async clear(prefix?: string): Promise<number> {
    const r = prefix
      ? await this.db.execute("DELETE FROM cache WHERE key LIKE $1 ESCAPE '!'", [prefix.replace(/[!%_]/g, "!$&") + "%"])
      : await this.db.execute("DELETE FROM cache WHERE patch <> $1", [ANY_PATCH]);
    return r.rowsAffected;
  }

  async getMeta(key: string): Promise<string | null> {
    const rows = await this.db.select<{ value: string }[]>("SELECT value FROM meta WHERE key = $1", [key]);
    return rows[0]?.value ?? null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    await this.db.execute(
      "INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [key, value],
    );
  }
}
