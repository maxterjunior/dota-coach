import { z } from "zod";
import { footer } from "../format";
import { heroList, respond, type Register } from "./_shared";

const ROUND_LABEL = { 1: "ronda 1 (picks seguros)", 2: "ronda 2", 3: "ronda 3 (last pick)" } as const;

export const registerRecommendRound: Register = (server, coach) => {
  server.registerTool(
    "recommend_round",
    {
      title: "Recomendar picks por ronda (draft 2-2-1)",
      description:
        "Modo rondas de All Pick: cada equipo elige 2, 2 y 1 héroes sin ver los picks del rival de esa ronda. Recomienda la mejor PAREJA para las 2 posiciones indicadas (o el last pick). En la ronda 1 prioriza héroes difíciles de counterear y fuertes en el meta; en el last pick, counter puro contra lo que ya reveló el rival. Uso en el draft, no en la partida.",
      inputSchema: {
        allies: heroList("Héroes que tu equipo ya eligió en rondas anteriores"),
        enemies: heroList("Héroes del rival ya revelados"),
        positions: z
          .array(z.number().int().min(1).max(5))
          .min(1)
          .max(2)
          .describe("Posiciones que tu equipo va a pickear en esta ronda: 2 en las rondas 1 y 2, 1 en el last pick"),
        my_pool: z.array(z.string()).max(30).optional().describe("Héroes que sabes jugar (reciben un bonus)"),
        round: z.number().int().min(1).max(3).optional().describe("Ronda (1-3). Si se omite, se deduce de cuántos aliados hay"),
      },
    },
    ({ allies, enemies, positions, my_pool, round }) =>
      respond(async () => {
        const { data: d, meta } = await coach.recommendRound({
          allies,
          enemies,
          positions,
          myPool: my_pool,
          round: round as 1 | 2 | 3 | undefined,
        });
        const lines = [
          `## Draft por rondas — ${ROUND_LABEL[d.round]}`,
          `Tu equipo: ${d.allies.join(", ") || "—"} · Rival revelado: ${d.enemies.join(", ") || "—"} · Posiciones a elegir: ${d.positions.join(" y ")}`,
          ``,
          `### ${d.positions.length > 1 ? "Mejores parejas" : "Mejores opciones"}`,
        ];
        d.suggestions.forEach((s, i) => {
          lines.push(`${i + 1}. ${s.picks.map((p) => `**${p.rec.name}** (pos ${p.position})`).join(" + ")} — puntaje ${s.score.toFixed(2)}`);
          for (const r of s.reasons) lines.push(`   - ${r}`);
          if (s.picks.length > 1) {
            for (const p of s.picks) {
              const top = p.rec.reasons.filter((r) => !r.startsWith("Cubre")).slice(0, 2);
              if (top.length) lines.push(`   - ${p.rec.name}: ${top.join("; ")}`);
            }
          }
        });
        if (d.positions.length > 1) {
          lines.push(``, `### Alternativas por posición`);
          for (const b of d.byPosition) lines.push(`- **Pos ${b.position}:** ${b.options.map((o) => `${o.name} (${o.score.toFixed(2)})`).join(", ")}`);
        }
        lines.push(footer(meta));
        return lines.join("\n");
      }),
  );
};
