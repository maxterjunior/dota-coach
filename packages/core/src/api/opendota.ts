import type { HttpClient } from "./http";
import type {
  DurationRow,
  HeroStatsRow,
  ItemPopularity,
  PlayerProfile,
  MatchDetail,
  MatchupRow,
  RecentMatch,
  StatsProvider,
} from "./types";

export const OPENDOTA_BASE = "https://api.opendota.com/api";

/** Implementación de StatsProvider con la API pública de OpenDota. */
export class OpenDotaProvider implements StatsProvider {
  readonly name = "OpenDota";

  constructor(
    private readonly http: HttpClient,
    private readonly apiKey?: string,
    private readonly base = OPENDOTA_BASE,
  ) {}

  private url(path: string): string {
    const u = `${this.base}${path}`;
    return this.apiKey ? `${u}${u.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(this.apiKey)}` : u;
  }

  getHeroStats() {
    return this.http.getJson<HeroStatsRow[]>(this.url("/heroStats"));
  }
  getMatchups(heroId: number) {
    return this.http.getJson<MatchupRow[]>(this.url(`/heroes/${heroId}/matchups`));
  }
  getItemPopularity(heroId: number) {
    return this.http.getJson<ItemPopularity>(this.url(`/heroes/${heroId}/itemPopularity`));
  }
  getDurations(heroId: number) {
    return this.http.getJson<DurationRow[]>(this.url(`/heroes/${heroId}/durations`));
  }
  getRecentMatches(accountId: number) {
    return this.http.getJson<RecentMatch[]>(this.url(`/players/${accountId}/recentMatches`));
  }
  getPlayer(accountId: number) {
    return this.http.getJson<PlayerProfile>(this.url(`/players/${accountId}`));
  }
  getMatch(matchId: number) {
    return this.http.getJson<MatchDetail>(this.url(`/matches/${matchId}`));
  }
  async requestParse(matchId: number) {
    await this.http.postJson(this.url(`/request/${matchId}`));
  }
}
