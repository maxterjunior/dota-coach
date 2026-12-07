import { date, footer } from "../format";
import { respond, type Register } from "./_shared";

export const registerGetPatchInfo: Register = (server, coach) => {
  server.registerTool(
    "get_patch_info",
    {
      title: "Información del parche",
      description:
        "Versión actual de Dota 2, fecha de salida y resumen de cambios: héroes e ítems buffeados, nerfeados o con cambios mixtos (clasificación automática aproximada a partir de las notas oficiales de Valve).",
      inputSchema: {},
    },
    () =>
      respond(async () => {
        const { data: d, meta } = await coach.getPatchInfo();
        const names = (l: { name: string; changes: number }[], max = 25) =>
          l.length ? l.slice(0, max).map((x) => x.name).join(", ") + (l.length > max ? ` y ${l.length - max} más` : "") : "ninguno";
        return [
          `## Parche ${d.patch}`,
          `Publicado: ${date(d.releasedAt)} · Notas completas: ${d.url}`,
          ``,
          `### Héroes (${d.heroes.buffed.length + d.heroes.nerfed.length + d.heroes.mixed.length} con cambios)`,
          `- **Buffeados:** ${names(d.heroes.buffed)}`,
          `- **Nerfeados:** ${names(d.heroes.nerfed)}`,
          `- **Mixtos/neutros:** ${names(d.heroes.mixed)}`,
          ``,
          `### Ítems`,
          `- **Buffeados:** ${names(d.items.buffed)}`,
          `- **Nerfeados:** ${names(d.items.nerfed)}`,
          `- **Mixtos/neutros:** ${names(d.items.mixed)}`,
          `- Ítems neutrales con cambios: ${d.neutralItemsChanged}`,
          ``,
          d.general.length ? `### Cambios generales\n${d.general.map((g) => `- **${g.title || "General"}:** ${g.lines.length} cambios`).join("\n")}` : "",
          ``,
          `_La clasificación buff/nerf es automática (compara los valores "de X a Y") y puede equivocarse en cambios complejos._`,
          footer(meta),
        ].join("\n");
      }),
  );
};
