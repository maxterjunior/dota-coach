import { FUNCTION_LABELS, type TeamAnalysis } from "@dota-coach/core";
import { footer, pct, pp } from "../format";
import { heroList, respond, type Register } from "./_shared";

const CURVE: Record<TeamAnalysis["curveLabel"], string> = {
  early: "fuerte en early (le conviene ganar rápido)",
  late: "fuerte en late (escala con el tiempo)",
  equilibrado: "equilibrado",
  "sin datos": "sin datos suficientes",
};

function team(title: string, t: TeamAnalysis): string {
  if (!t.heroes.length) return `### ${title}\nSin héroes.`;
  const heroes = t.heroes
    .map((h) => `${h.name}${h.curve?.delta != null ? ` (${h.curve.label}, ${pp(h.curve.delta)})` : ""}`)
    .join(", ");
  return [
    `### ${title}`,
    `Héroes: ${heroes}`,
    `- **Cubre:** ${t.covered.map((f) => FUNCTION_LABELS[f]).join(", ") || "nada todavía"}`,
    `- **Le falta:** ${t.missing.map((f) => FUNCTION_LABELS[f]).join(", ") || "nada"}`,
    `- **Daño:** físico ${pct(t.damage.physical, 0)} · mágico ${pct(t.damage.magical, 0)} · puro ${pct(t.damage.pure, 0)}`,
    `- **Curva de poder:** ${CURVE[t.curveLabel]}${t.curveDelta != null ? ` (late − early: ${pp(t.curveDelta)})` : ""}`,
  ].join("\n");
}

export const registerAnalyzeDraft: Register = (server, coach) => {
  server.registerTool(
    "analyze_draft",
    {
      title: "Analizar draft",
      description:
        "Funciones cubiertas y faltantes de cada equipo (iniciación, control, daño físico/mágico, aguante/salvadas, push, waveclear), reparto de daño y curva de poder early vs late basada en el winrate por duración de partida.",
      inputSchema: {
        allies: heroList("Héroes de tu equipo"),
        enemies: heroList("Héroes del rival"),
      },
    },
    ({ allies, enemies }) =>
      respond(async () => {
        const { data: d, meta } = await coach.analyzeDraft({ allies, enemies });
        return [
          `## Análisis del draft`,
          team("Tu equipo", d.allies),
          ``,
          team("Rival", d.enemies),
          ``,
          `### Alertas`,
          d.alerts.length ? d.alerts.map((a) => `- ${a}`).join("\n") : "- Nada destacable.",
          `\n_Funciones según los roles de dotaconstants; el perfil de daño es aproximado (tipo de daño de las habilidades + ataque básico)._`,
          footer(meta),
        ].join("\n");
      }),
  );
};
