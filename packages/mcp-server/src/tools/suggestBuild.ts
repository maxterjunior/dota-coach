import { z } from "zod";
import type { BuildItem } from "@dota-coach/core";
import { footer } from "../format";
import { heroList, respond, type Register } from "./_shared";

const list = (items: BuildItem[]) =>
  items.length ? items.map((i) => `${i.name}${i.cost ? ` (${i.cost})` : ""}`).join(", ") : "sin datos";

export const registerSuggestBuild: Register = (server, coach) => {
  server.registerTool(
    "suggest_build",
    {
      title: "Sugerir build",
      description:
        "Ítems por fase (inicio, early, mid, late) según lo más comprado con ese héroe, más ítems situacionales según el draft enemigo (daño mágico/físico, ilusiones, evasión, invisibilidad, curación, control...).",
      inputSchema: {
        hero: z.string().describe("Tu héroe (nombre en inglés o alias)"),
        enemies: heroList("Héroes del rival"),
        position: z.number().int().min(1).max(5).optional().describe("Tu posición (1-5); decide si se sugieren ítems de core o de support"),
      },
    },
    ({ hero, enemies, position }) =>
      respond(async () => {
        const { data: d, meta } = await coach.suggestBuild({ hero, enemies, position });
        return [
          `## Build de ${d.hero.name} (${d.role === "core" ? "core" : "support"})`,
          `- **Inicio:** ${list(d.phases.start)}`,
          `- **Early:** ${list(d.phases.early)}`,
          `- **Mid:** ${list(d.phases.mid)}`,
          `- **Late:** ${list(d.phases.late)}`,
          ``,
          `### Situacionales contra este draft`,
          d.situational.length
            ? d.situational.map((s) => `- **${s.name}**${s.cost ? ` (${s.cost})` : ""}: ${s.reasons.join("; ")}`).join("\n")
            : enemies?.length
              ? "- Nada especial: sigue la build estándar."
              : "- Indica los héroes enemigos para ver ítems situacionales.",
          footer(meta),
        ].join("\n");
      }),
  );
};
