import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Vite sirve la interfaz. Dentro de Tauri, las peticiones a internet pasan por el
 * plugin HTTP de Rust. En el "modo navegador" (pnpm dev:web, solo para desarrollo),
 * no hay Rust: usamos este proxy para esquivar el bloqueo CORS de los navegadores.
 *
 * Si config.json tiene la API key de OpenDota o el token de STRATZ, el proxy los agrega
 * a cada petición del lado del servidor de Vite: nunca llegan al código del navegador.
 */
function readConfig(): { openDotaApiKey?: string; stratzApiToken?: string } {
  const base =
    process.platform === "win32"
      ? join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "dota-coach")
      : process.platform === "darwin"
        ? join(homedir(), "Library", "Application Support", "dota-coach")
        : join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "dota-coach");
  const file = join(base, "config.json");
  if (!existsSync(file)) return {};
  try {
    const c = JSON.parse(readFileSync(file, "utf8")) as { openDotaApiKey?: string; stratzApiToken?: string };
    return { openDotaApiKey: c.openDotaApiKey?.trim() || undefined, stratzApiToken: c.stratzApiToken?.trim() || undefined };
  } catch {
    return {};
  }
}

const { openDotaApiKey: apiKey, stratzApiToken } = readConfig();

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  define: {
    // Solo dice SI hay key (para ajustar el ritmo de peticiones), no la key.
    __PROXY_HAS_OPENDOTA_KEY__: JSON.stringify(Boolean(apiKey)),
    __PROXY_HAS_STRATZ_TOKEN__: JSON.stringify(Boolean(stratzApiToken)),
  },
  server: {
    port: 1420,
    strictPort: true,
    proxy: {
      "/proxy/opendota": {
        target: "https://api.opendota.com",
        changeOrigin: true,
        rewrite: (p) => {
          const path = p.replace(/^\/proxy\/opendota/, "");
          return apiKey ? `${path}${path.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(apiKey)}` : path;
        },
      },
      "/proxy/stratz": {
        target: "https://api.stratz.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/stratz/, ""),
        configure: (proxy) => {
          // Reemplaza el token de relleno del navegador por el real; STRATZ exige este User-Agent.
          proxy.on("proxyReq", (req) => {
            if (stratzApiToken) req.setHeader("authorization", `Bearer ${stratzApiToken}`);
            req.setHeader("user-agent", "STRATZ_API");
          });
        },
      },
      "/proxy/github": { target: "https://raw.githubusercontent.com", changeOrigin: true, rewrite: (p) => p.replace(/^\/proxy\/github/, "") },
      "/proxy/valve": { target: "https://www.dota2.com", changeOrigin: true, rewrite: (p) => p.replace(/^\/proxy\/valve/, "") },
    },
  },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    target: "es2022",
    sourcemap: false,
  },
});
