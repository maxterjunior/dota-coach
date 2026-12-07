import { invoke, isTauri } from "@tauri-apps/api/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { DotaCoach, MemoryStorage, type FetchLike } from "@dota-coach/core";
import { TauriSqlStorage } from "./tauriStorage";

/** Configuración compartida con el servidor MCP (config.json en la carpeta de datos). */
export interface AppConfig {
  dataDir: string;
  configPath: string;
  dbPath: string;
  openDotaApiKey: string | null;
  accountId: number | null;
  pool: string[];
}

export interface Platform {
  coach: DotaCoach;
  config: AppConfig | null;
  /** "tauri" = app de escritorio; "browser" = modo navegador de desarrollo. */
  mode: "tauri" | "browser";
}

/** En modo navegador, reescribe las URLs externas al proxy de Vite (ver vite.config.ts). */
const PROXIES: [string, string][] = [
  ["https://api.opendota.com", "/proxy/opendota"],
  ["https://raw.githubusercontent.com", "/proxy/github"],
  ["https://www.dota2.com", "/proxy/valve"],
];
const proxyFetch: FetchLike = (url, init) => {
  const hit = PROXIES.find(([origin]) => url.startsWith(origin));
  return fetch(hit ? hit[1] + url.slice(hit[0].length) : url, init);
};

export async function createPlatform(): Promise<Platform> {
  if (isTauri()) {
    const config = await invoke<AppConfig>("load_config");
    const storage = await TauriSqlStorage.open(config.dbPath);
    const coach = new DotaCoach({
      storage,
      fetch: (url, init) => tauriFetch(url, init),
      openDotaApiKey: config.openDotaApiKey ?? undefined,
      accountId: config.accountId ?? undefined,
    });
    return { coach, config, mode: "tauri" };
  }
  // Modo navegador: sin Rust no hay SQLite ni config.json; caché en memoria.
  // Si el proxy agrega la API key, se puede pedir más rápido (ver vite.config.ts).
  const coach = new DotaCoach({
    storage: new MemoryStorage(),
    fetch: proxyFetch,
    httpOptions: __PROXY_HAS_OPENDOTA_KEY__ ? { minIntervalMs: 50 } : undefined,
  });
  return { coach, config: null, mode: "browser" };
}
