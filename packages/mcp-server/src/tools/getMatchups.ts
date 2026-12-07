import { z } from "zod";
import { footer, num, pct, pp, table } from "../format";
import { respond, type Register } from "./_shared";

export const registerGetMatchups: Register = (server, coach) => {
  server.registerTool(
    "get_matchups",
    {
      title: "Mejores y peores matchups",
      description:
        "Contra qué héroes le va mejor y peor a un héroe. La ventaja se mide frente al winrate medio del propio héroe y se pondera por tamaño de muestra.",
      inputSchema: {
        hero: z.string().describe("Nombre del héroe en inglés o alias"),
        limit: z.number().int().min(1).max(15).optional().describe("Cuántos mostrar de cada lado (por defecto 5)"),
      },
    },
    ({ hero, limit }) =>
      respond(async () => {
        const { data: d, meta } = await coach.getMatchups(hero, limit ?? 5);
        const rows = (l: typeof d.best) => l.map((m) => [m.name, pp(m.advantage), pct(m.winrate), num(m.games)]);
        const headers = ["Rival", "Ventaja", `Winrate de ${d.hero.name}`, "Partidas"];
        return [
          `## Matchups de ${d.hero.name}`,
          `Winrate medio en esta muestra: ${pct(d.baselineWinrate)} (${d.consideredMatchups} rivales con datos suficientes)`,
          ``,
          `### Mejores`,
          table(headers, rows(d.best)),
          ``,
          `### Peores`,
          table(headers, rows(d.worst)),
          footer(meta),
        ].join("\n");
      }),
  );
};
