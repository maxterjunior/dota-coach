import { footer } from "../format";
import { respond, type Register } from "./_shared";

export const registerRefreshData: Register = (server, coach) => {
  server.registerTool(
    "refresh_data",
    {
      title: "Forzar actualización",
      description: "Comprueba si hay parche nuevo, borra la caché del parche y vuelve a descargar constantes y estadísticas.",
      inputSchema: {},
    },
    () =>
      respond(async () => {
        const { data: d, meta } = await coach.refreshData();
        return [
          `## Datos actualizados`,
          `- Parche: ${d.patch}${d.patchChanged ? " (nuevo)" : ""}`,
          `- Entradas de caché borradas: ${d.clearedEntries}`,
          `- Héroes cargados: ${d.heroes} · filas de estadísticas: ${d.heroStatsRows}`,
          `- Matchups, builds y curvas se volverán a descargar al consultarlos.`,
          footer(meta),
        ].join("\n");
      }),
  );
};
