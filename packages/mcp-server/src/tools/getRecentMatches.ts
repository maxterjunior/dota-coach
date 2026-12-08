import { z } from "zod";
import { fmtTime } from "@dota-coach/core";
import { footer, table } from "../format";
import { respond, type Register } from "./_shared";

export const registerGetRecentMatches: Register = (server, coach) => {
  server.registerTool(
    "get_recent_matches",
    {
      title: "Mis partidas recientes",
      description:
        "Últimas partidas del jugador (por defecto el de DOTA_ACCOUNT_ID): héroe, resultado, KDA, GPM/XPM, duración e ID de la partida. Úsalo para encontrar el match_id que revisar con review_match.",
      inputSchema: {
        account_id: z.number().int().positive().optional().describe("Steam account ID; si se omite, el configurado"),
        limit: z.number().int().min(1).max(20).default(10).describe("Cuántas partidas mostrar (1-20)"),
      },
    },
    ({ account_id, limit }) =>
      respond(async () => {
        const { data, meta } = await coach.getRecentMatches(account_id);
        const rows = data.slice(0, limit);
        if (!rows.length) return `No hay partidas recientes públicas para esa cuenta.${footer(meta)}`;
        const wins = rows.filter((m) => m.won).length;
        return [
          `## Últimas ${rows.length} partidas — ${wins}V ${rows.length - wins}D`,
          table(
            ["Fecha", "Héroe", "Resultado", "KDA", "GPM/XPM", "Duración", "match_id"],
            rows.map((m) => [
              new Date(m.start_time * 1000).toISOString().slice(0, 16).replace("T", " "),
              m.hero,
              m.won ? "Victoria" : "Derrota",
              `${m.kills}/${m.deaths}/${m.assists}`,
              `${m.gold_per_min}/${m.xp_per_min}`,
              fmtTime(m.duration),
              m.match_id,
            ]),
          ),
          "",
          "Para revisar una, usa review_match con su match_id.",
          footer(meta),
        ].join("\n");
      }),
  );
};
