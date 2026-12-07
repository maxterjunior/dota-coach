import type { ResultMeta } from "@dota-coach/core";

/** Utilidades para presentar resultados en texto (markdown) en español. */

export const pct = (x: number | null | undefined, digits = 1) =>
  x == null ? "—" : `${(x * 100).toFixed(digits)}%`;

export const pp = (x: number) => {
  const v = (x * 100).toFixed(1);
  return `${x > 0 ? "+" : ""}${v} pp`;
};

export const num = (n: number) => n.toLocaleString("es-ES");

export const date = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";

/** Pie común: parche, muestra, fecha de los datos y avisos. */
export function footer(meta: ResultMeta): string {
  const parts = [`Parche ${meta.patch}`];
  if (meta.sampleSize != null) parts.push(`muestra: ${num(meta.sampleSize)} partidas`);
  parts.push(`datos: ${meta.source}, ${date(meta.dataFetchedAt)}`);
  const lines = [`\n---\n_${parts.join(" · ")}_`];
  for (const w of meta.warnings) lines.push(`> Aviso: ${w}`);
  return lines.join("\n");
}

export function table(headers: string[], rows: (string | number)[][]): string {
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}
