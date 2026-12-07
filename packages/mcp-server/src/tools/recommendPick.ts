import { z } from "zod";
import { footer } from "../format";
import { heroList, respond, type Register } from "./_shared";

export const registerRecommendPick: Register = (server, coach) => {
  server.registerTool(
    "recommend_pick",
    {
      title: "Recomendar pick",
      description:
        "Top de héroes para elegir en el draft con su puntaje y el motivo. Puntaje = ventaja de matchup contra los enemigos (ponderada por muestra) + cobertura de funciones que le faltan al equipo + equilibrio de tipo de daño + bonus por pool + meta + sinergia con los aliados (STRATZ). Uso previo a la partida (draft), no en vivo.",
      inputSchema: {
        allies: heroList("Héroes ya elegidos por tu equipo"),
        enemies: heroList("Héroes ya elegidos por el rival"),
        position: z.number().int().min(1).max(5).optional().describe("Tu posición: 1 carry, 2 mid, 3 offlane, 4 soft support, 5 hard support"),
        open_positions: z
          .array(z.number().int().min(1).max(5))
          .max(5)
          .optional()
          .describe("Posiciones que tu equipo aún no tiene cubiertas. Sin `position`, solo se recomiendan héroes que encajan en alguna de ellas"),
        my_pool: z.array(z.string()).max(30).optional().describe("Héroes que sabes jugar (reciben un bonus)"),
        limit: z.number().int().min(1).max(10).optional().describe("Cuántas recomendaciones (por defecto 5)"),
      },
    },
    ({ allies, enemies, position, open_positions, my_pool, limit }) =>
      respond(async () => {
        const { data: d, meta } = await coach.recommendPick({ allies, enemies, position, openPositions: open_positions, myPool: my_pool, limit });
        const head = [
          `## Recomendación de pick${d.position ? ` (posición ${d.position})` : d.openPositions.length ? ` (posiciones libres: ${d.openPositions.join(", ")})` : ""}`,
          `Tu equipo: ${d.allies.join(", ") || "—"} · Rival: ${d.enemies.join(", ") || "—"}`,
          ``,
        ];
        const body = d.recommendations.map((r, i) => {
          const b = r.breakdown;
          return [
            `${i + 1}. **${r.name}**${!d.position && r.position ? ` (pos ${r.position})` : ""} — puntaje ${r.score.toFixed(2)}${r.lowSample ? " (muestra baja)" : ""}`,
            ...r.reasons.map((x) => `   - ${x}`),
            `   - _Desglose: matchup ${b.matchup.toFixed(2)} · cobertura ${b.coverage.toFixed(2)} · daño ${b.damageBalance.toFixed(2)} · pool ${b.pool} · meta ${b.meta.toFixed(2)} · sinergia ${b.synergy.toFixed(2)}_`,
          ].join("\n");
        });
        if (!body.length) body.push("No encontré héroes que encajen con esa posición y draft.");
        return [...head, ...body, footer(meta)].join("\n");
      }),
  );
};
