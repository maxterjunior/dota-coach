import { ANY_PATCH, type CacheEntry, type Storage } from "./Storage";

/** Adaptador en memoria: útil para tests y como respaldo si no hay base de datos. */
export class MemoryStorage implements Storage {
  private entries = new Map<string, CacheEntry>();
  private meta = new Map<string, string>();

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    return (this.entries.get(key) as CacheEntry<T> | undefined) ?? null;
  }
  async set<T>(entry: CacheEntry<T>): Promise<void> {
    this.entries.set(entry.key, entry);
  }
  async deleteOtherPatches(patch: string): Promise<number> {
    let n = 0;
    for (const [k, e] of this.entries) {
      if (e.patch !== patch && e.patch !== ANY_PATCH) {
        this.entries.delete(k);
        n++;
      }
    }
    return n;
  }
  async clear(prefix?: string): Promise<number> {
    let n = 0;
    for (const [k, e] of this.entries) {
      const match = prefix ? k.startsWith(prefix) : e.patch !== ANY_PATCH;
      if (match) {
        this.entries.delete(k);
        n++;
      }
    }
    return n;
  }
  async getMeta(key: string): Promise<string | null> {
    return this.meta.get(key) ?? null;
  }
  async setMeta(key: string, value: string): Promise<void> {
    this.meta.set(key, value);
  }
}
