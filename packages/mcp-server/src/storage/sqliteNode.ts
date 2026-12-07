import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ANY_PATCH, type CacheEntry, type Storage } from "@dota-coach/core";

/**
 * Adaptador de Storage con SQLite, usando el módulo `node:sqlite` que trae Node 22
 * (no hace falta compilar nada). El archivo lo comparte la app de escritorio.
 *
 * Modo WAL: permite que un proceso lea mientras otro escribe, para que el servidor
 * MCP y la app Tauri puedan usar la misma base a la vez. busy_timeout hace que, si la
 * base está ocupada un instante, se espere en vez de fallar.
 */
export class SqliteNodeStorage implements Storage {
  private db: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS cache (
        key        TEXT PRIMARY KEY,
        patch      TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        data       TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS cache_patch ON cache(patch);
      CREATE TABLE IF NOT EXISTS meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    const row = this.db.prepare("SELECT key, patch, fetched_at, data FROM cache WHERE key = ?").get(key) as
      | { key: string; patch: string; fetched_at: number; data: string }
      | undefined;
    if (!row) return null;
    return { key: row.key, patch: row.patch, fetchedAt: Number(row.fetched_at), data: JSON.parse(row.data) as T };
  }

  async set<T>(e: CacheEntry<T>): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO cache (key, patch, fetched_at, data) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET patch = excluded.patch, fetched_at = excluded.fetched_at, data = excluded.data`,
      )
      .run(e.key, e.patch, e.fetchedAt, JSON.stringify(e.data));
  }

  async deleteOtherPatches(patch: string): Promise<number> {
    const r = this.db.prepare("DELETE FROM cache WHERE patch <> ? AND patch <> ?").run(patch, ANY_PATCH);
    return Number(r.changes);
  }

  async clear(prefix?: string): Promise<number> {
    const r = prefix
      ? // "!" como carácter de escape para que "%" y "_" del prefijo no actúen como comodines.
        this.db.prepare("DELETE FROM cache WHERE key LIKE ? ESCAPE '!'").run(prefix.replace(/[!%_]/g, "!$&") + "%")
      : this.db.prepare("DELETE FROM cache WHERE patch <> ?").run(ANY_PATCH);
    return Number(r.changes);
  }

  async getMeta(key: string): Promise<string | null> {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    this.db
      .prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  close() {
    this.db.close();
  }
}
