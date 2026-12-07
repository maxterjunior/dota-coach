/**
 * Servidor MCP de Dota Coach (transporte stdio).
 *
 * Claude Code lanza este proceso y habla con él por stdin/stdout usando el protocolo
 * MCP. Por eso NUNCA se escribe nada en stdout salvo los mensajes del protocolo:
 * los logs van a stderr (console.error).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { DotaCoach } from "@dota-coach/core";
import { loadConfig } from "./config";
import { SqliteNodeStorage } from "./storage/sqliteNode";
import { allTools } from "./tools";

async function main() {
  const config = loadConfig();
  const storage = new SqliteNodeStorage(config.dbPath);
  const coach = new DotaCoach({
    storage,
    fetch: (url, init) => fetch(url, init),
    openDotaApiKey: config.openDotaApiKey,
    stratzApiToken: config.stratzApiToken,
    accountId: config.accountId,
    pool: config.pool,
    weights: config.weights,
  });

  const server = new McpServer(
    { name: "dota-coach", version: "0.1.0" },
    {
      instructions:
        "Asistente de Dota 2 para el draft, consultar builds y revisar partidas, con datos del parche actual (OpenDota, dotaconstants y notas de Valve). No es para usar durante la partida. Responde en español y menciona siempre el parche y el tamaño de muestra que acompañan cada resultado.",
    },
  );
  for (const register of allTools) register(server, coach);

  await server.connect(new StdioServerTransport());
  console.error(
    `[dota-coach] servidor MCP listo · base de datos: ${config.dbPath} · ` +
      `API key de OpenDota: ${config.openDotaApiKey ? "sí" : "no"} · token de STRATZ: ${config.stratzApiToken ? "sí" : "no"} · account ID: ${config.accountId ?? "sin configurar"}`,
  );

  // Comprueba el parche al arrancar, en segundo plano (no bloquea la conexión).
  coach.listHeroes().then(
    (r) => console.error(`[dota-coach] parche ${r.meta.patch}, ${r.data.length} héroes`),
    (err) => console.error(`[dota-coach] no se pudo precargar datos: ${err instanceof Error ? err.message : err}`),
  );

  const shutdown = () => {
    storage.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[dota-coach] error fatal:", err);
  process.exit(1);
});
