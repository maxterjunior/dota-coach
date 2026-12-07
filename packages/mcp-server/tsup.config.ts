import { defineConfig } from "tsup";

// Empaqueta el servidor en un solo archivo dist/index.js.
// "core" se incluye dentro del bundle (noExternal) porque se publica como código TypeScript.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  clean: true,
  noExternal: ["@dota-coach/core"],
  // Conserva "node:sqlite" tal cual: ese módulo no existe sin el prefijo "node:".
  removeNodeProtocol: false,
  banner: { js: "#!/usr/bin/env node" },
});
