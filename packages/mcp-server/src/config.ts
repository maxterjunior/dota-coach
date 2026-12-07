import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Configuración del servidor. Se lee de dos lugares (las variables de entorno ganan):
 *
 * 1) Archivo `config.json` en la carpeta de datos del usuario
 *    (Windows: %APPDATA%\dota-coach\config.json). Es el lugar recomendado para la
 *    API key porque queda FUERA del repositorio y no se sube a git. La app de
 *    escritorio usará el mismo archivo. Ejemplo:
 *      { "openDotaApiKey": "xxxx", "accountId": 123456789 }
 *
 * 2) Variables de entorno (por ejemplo, en el bloque "env" de .mcp.json):
 *      DOTA_COACH_DB       ruta del archivo SQLite
 *      OPENDOTA_API_KEY    key de OpenDota (sube el límite de peticiones)
 *      DOTA_ACCOUNT_ID     tu Steam account ID de 32 bits (el número de tu perfil en OpenDota)
 *      DOTA_COACH_WEIGHTS  ruta a un JSON con pesos que reemplazan a los de weights.json
 */
export function dataDir(): string {
  if (process.platform === "win32") return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "dota-coach");
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", "dota-coach");
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "dota-coach");
}

interface FileConfig {
  openDotaApiKey?: string;
  stratzApiToken?: string;
  pool?: string[];
  accountId?: number | string;
  dbPath?: string;
}

function readJson<T>(path: string, what: string): T | undefined {
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (err) {
    throw new Error(`No pude leer ${what} de ${path}: ${(err as Error).message}`);
  }
}

export function loadConfig() {
  const configPath = join(dataDir(), "config.json");
  const file = readJson<FileConfig>(configPath, "la configuración") ?? {};

  const accountRaw = (process.env.DOTA_ACCOUNT_ID ?? file.accountId)?.toString().trim();
  const accountId = accountRaw ? Number(accountRaw) : undefined;
  if (accountRaw && !Number.isInteger(accountId)) {
    throw new Error(`El account ID debe ser un número; recibí "${accountRaw}".`);
  }

  const weightsPath = process.env.DOTA_COACH_WEIGHTS?.trim() || join(dataDir(), "weights.json");
  const weights = readJson<Record<string, unknown>>(weightsPath, "los pesos");

  return {
    configPath,
    dbPath: process.env.DOTA_COACH_DB?.trim() || file.dbPath || join(dataDir(), "cache.db"),
    openDotaApiKey: process.env.OPENDOTA_API_KEY?.trim() || file.openDotaApiKey?.trim() || undefined,
    stratzApiToken: process.env.STRATZ_API_TOKEN?.trim() || file.stratzApiToken?.trim() || undefined,
    accountId,
    pool: Array.isArray(file.pool) ? file.pool.filter((x): x is string => typeof x === "string") : [],
    weights,
    weightsPath: weights ? weightsPath : null,
  };
}
