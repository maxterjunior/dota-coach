import { DotaCoachError } from "../errors";
import type { HttpClient } from "./http";

export const STRATZ_GRAPHQL = "https://api.stratz.com/graphql";

/** Posiciones 1-5 tal como las nombra STRATZ. */
const POSITIONS = ["POSITION_1", "POSITION_2", "POSITION_3", "POSITION_4", "POSITION_5"] as const;

/** Partidas y victorias de un héroe en una posición (todas las ligas, período por defecto de STRATZ). */
export interface HeroPositionRow {
  heroId: number;
  /** 1..5 */
  position: number;
  matchCount: number;
  winCount: number;
}

/** Cómo le va a `heroId` jugando en el mismo equipo que `withId`. */
export interface SynergyRow {
  heroId: number;
  withId: number;
  /**
   * Sinergia de STRATZ en puntos porcentuales: cuánto más (o menos) ganan juntos de lo que
   * se esperaría por el winrate de cada uno por separado.
   */
  synergy: number;
  matchCount: number;
  winCount: number;
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: { message: string }[];
}

/**
 * Cliente mínimo de la API GraphQL de STRATZ (https://stratz.com/api).
 * Requiere un token gratis. STRATZ pide además la cabecera User-Agent "STRATZ_API".
 * Solo se usa para saber en qué posición (1-5) se juega cada héroe: OpenDota solo
 * distingue carriles y no separa la pos 4 de la pos 5.
 */
export class StratzClient {
  constructor(
    private readonly http: HttpClient,
    private readonly token: string,
    private readonly url = STRATZ_GRAPHQL,
  ) {}

  private async query<T>(query: string): Promise<T> {
    const res = await this.http.postJson<GraphQLResponse<T>>(
      this.url,
      { query },
      { authorization: `Bearer ${this.token}`, "user-agent": "STRATZ_API" },
    );
    if (res.errors?.length || !res.data) {
      // Los errores de GraphQL llegan con HTTP 200.
      throw new DotaCoachError(`STRATZ respondió con error: ${res.errors?.map((e) => e.message).join("; ") ?? "respuesta sin datos"}`);
    }
    return res.data;
  }

  /** Partidas por héroe y posición, de todos los héroes en una sola consulta (~45 KB). */
  async heroPositions(): Promise<HeroPositionRow[]> {
    const data = await this.query<{
      heroStats: { stats: { heroId: number; position: string; matchCount: number; winCount: number }[] };
    }>(
      `{ heroStats { stats(groupByPosition: true, positionIds: [${POSITIONS.join(", ")}]) { heroId position matchCount winCount } } }`,
    );
    return data.heroStats.stats
      .map((r) => ({ heroId: r.heroId, position: POSITIONS.indexOf(r.position as (typeof POSITIONS)[number]) + 1, matchCount: r.matchCount, winCount: r.winCount }))
      .filter((r) => r.position > 0);
  }

  /** Sinergia de un héroe con cada uno de los demás como aliado (~6 KB). */
  async heroSynergy(heroId: number): Promise<SynergyRow[]> {
    if (!Number.isInteger(heroId) || heroId <= 0) throw new DotaCoachError(`Id de héroe inválido: ${heroId}`);
    const data = await this.query<{
      heroStats: { matchUp: { with: { heroId2: number; synergy: number; matchCount: number; winCount: number }[] }[] };
    }>(`{ heroStats { matchUp(heroId: ${heroId}, take: 200) { with { heroId2 synergy matchCount winCount } } } }`);
    return (data.heroStats.matchUp[0]?.with ?? []).map((r) => ({
      heroId,
      withId: r.heroId2,
      synergy: r.synergy,
      matchCount: r.matchCount,
      winCount: r.winCount,
    }));
  }
}
