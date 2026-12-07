import type { HttpClient } from "./http";
import type { PatchListItem, PatchNotes } from "./types";

/** Feed oficial de notas de parche de Valve (el mismo que usa dota2.com/patches). */
export const VALVE_DATAFEED = "https://www.dota2.com/datafeed";

export class ValvePatchClient {
  constructor(
    private readonly http: HttpClient,
    private readonly base = VALVE_DATAFEED,
  ) {}

  async list(): Promise<PatchListItem[]> {
    const res = await this.http.getJson<{ patches: PatchListItem[]; success: boolean }>(
      `${this.base}/patchnoteslist?language=english`,
    );
    if (!res.success || !Array.isArray(res.patches)) throw new Error("Respuesta inesperada de patchnoteslist");
    return res.patches;
  }

  async notes(version: string, language = "spanish"): Promise<PatchNotes> {
    const res = await this.http.getJson<PatchNotes & { success: boolean }>(
      `${this.base}/patchnotes?version=${encodeURIComponent(version)}&language=${language}`,
    );
    if (!res.success) throw new Error(`No hay notas para el parche ${version}`);
    return res;
  }
}
