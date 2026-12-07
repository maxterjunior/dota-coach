import { z } from "zod";
import { fmtTime } from "@dota-coach/core";
import { footer, num, pct } from "../format";
import { respond, type Register } from "./_shared";

export const registerReviewMatch: Register = (server, coach) => {
  server.registerTool(
    "review_match",
    {
      title: "Revisar partida",
      description:
        "Revisión post-partida: GPM/XPM, KDA, muertes, wards, timings de ítems y 3 puntos concretos a mejorar. Por defecto revisa al jugador configurado en DOTA_ACCOUNT_ID; si no, indica el héroe o el account_id.",
      inputSchema: {
        match_id: z.number().int().positive().describe("ID de la partida (se ve en el cliente de Dota o en OpenDota)"),
        account_id: z.number().int().positive().optional().describe("Steam account ID del jugador a revisar"),
        hero: z.string().optional().describe("Héroe del jugador a revisar, si no hay account_id"),
      },
    },
    ({ match_id, account_id, hero }) =>
      respond(async () => {
        const { data: r, meta } = await coach.reviewMatch({ matchId: match_id, accountId: account_id, hero });
        const bm = (k: string) => (r.benchmarks[k] !== undefined ? ` (percentil ${Math.round(r.benchmarks[k]! * 100)})` : "");
        return [
          `## Partida ${r.matchId} — ${r.hero} (${r.role}) — ${r.won ? "Victoria" : "Derrota"} en ${fmtTime(r.durationSec)}`,
          `- **KDA:** ${r.kda.kills}/${r.kda.deaths}/${r.kda.assists}`,
          `- **GPM:** ${r.gpm}${bm("gold_per_min")} · **XPM:** ${r.xpm}${bm("xp_per_min")}`,
          `- **Last hits/denies:** ${r.lastHits}/${r.denies}${r.lastHitsAt10 != null ? ` · al minuto 10: ${r.lastHitsAt10}` : ""}`,
          r.heroDamage != null ? `- **Daño a héroes:** ${num(r.heroDamage)}${bm("hero_damage_per_min")} · **a torres:** ${num(r.towerDamage ?? 0)}` : "",
          `- **Wards:** ${r.wards.observers ?? "—"} observers, ${r.wards.sentries ?? "—"} sentries`,
          r.teamfightParticipation != null ? `- **Participación en kills:** ${pct(r.teamfightParticipation, 0)}` : "",
          `- **Timings:** ${r.itemTimings.length ? r.itemTimings.map((t) => `${t.name} ${fmtTime(t.time)}`).join(", ") : r.parsed ? "sin ítems grandes" : "requiere partida parseada"}`,
          ``,
          `### 3 cosas para mejorar`,
          ...r.improvements.map((t, i) => `${i + 1}. ${t}`),
          footer(meta),
        ]
          .filter((l) => l !== "")
          .join("\n");
      }),
  );
};
