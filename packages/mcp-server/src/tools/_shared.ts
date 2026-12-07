import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DotaCoachError, type DotaCoach } from "@dota-coach/core";
import { z } from "zod";

export type Register = (server: McpServer, coach: DotaCoach) => void;

export const heroList = (desc: string) =>
  z.array(z.string()).max(5).optional().describe(desc);

/** Envuelve un handler: devuelve el texto o un error legible (isError) en vez de romper. */
export async function respond(fn: () => Promise<string>) {
  try {
    return { content: [{ type: "text" as const, text: await fn() }] };
  } catch (err) {
    const msg =
      err instanceof DotaCoachError
        ? err.message
        : `Error inesperado: ${err instanceof Error ? err.message : String(err)}`;
    return { content: [{ type: "text" as const, text: msg }], isError: true };
  }
}
