import { z } from "zod";
import { footer, num, pct, table } from "../format";
import { respond, type Register } from "./_shared";

export const registerGetHeroStats: Register = (server, coach) => {
  server.registerTool(
    "get_hero_stats",
    {
      title: "Estadísticas de un héroe",
      description:
        "Winrate y pickrate de un héroe por rango (Heraldo a Inmortal), además de roles, atributo y datos de partidas profesionales. Acepta el nombre en inglés o un alias común (am, wr, pa, cm...).",
      inputSchema: { hero: z.string().describe("Nombre del héroe en inglés o alias, p. ej. 'Anti-Mage' o 'am'") },
    },
    ({ hero }) =>
      respond(async () => {
        const { data: d, meta } = await coach.getHeroStats(hero);
        return [
          `## ${d.hero.name}`,
          `Atributo: ${d.primaryAttr} · Ataque: ${d.attackType} · Roles: ${d.roles.join(", ")}`,
          `Winrate general: **${pct(d.overall.winrate)}** en ${num(d.overall.games)} partidas`,
          ``,
          table(
            ["Rango", "Winrate", "Pickrate", "Partidas"],
            d.brackets.map((b) => [b.bracket, pct(b.winrate), pct(b.pickrate), num(b.games)]),
          ),
          ``,
          `Pro: ${d.pro.picks} picks, ${d.pro.bans} bans, winrate ${pct(d.pro.winrate)}`,
          footer(meta),
        ].join("\n");
      }),
  );
};
