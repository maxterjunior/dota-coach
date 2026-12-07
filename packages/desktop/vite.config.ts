import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Vite sirve la interfaz. Dentro de Tauri, las peticiones a internet pasan por el
 * plugin HTTP de Rust. En el "modo navegador" (pnpm dev:web, solo para desarrollo),
 * no hay Rust: usamos este proxy para esquivar el bloqueo CORS de los navegadores.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    proxy: {
      "/proxy/opendota": { target: "https://api.opendota.com", changeOrigin: true, rewrite: (p) => p.replace(/^\/proxy\/opendota/, "") },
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
