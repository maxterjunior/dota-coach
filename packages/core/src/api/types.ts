/**
 * Tipos de los datos externos y la interfaz de proveedor de estadísticas.
 *
 * `StatsProvider` es el punto de extensión para STRATZ: hoy solo existe la
 * implementación de OpenDota, pero el resto del código depende de esta interfaz.
 */

/** Fila de /heroStats de OpenDota. Las claves "1_pick".."8_pick" son por rango (Heraldo..Inmortal). */
export interface HeroStatsRow {
  id: number;
  name: string;
  localized_name: string;
  primary_attr: "str" | "agi" | "int" | "all";
  attack_type: "Melee" | "Ranged";
  roles: string[];
  img: string;
  icon: string;
  pub_pick: number;
  pub_win: number;
  pro_pick: number;
  pro_win: number;
  pro_ban: number;
  [bracketKey: `${number}_pick` | `${number}_win`]: number;
}

/** Fila de /heroes/{id}/matchups: resultados del héroe consultado contra `hero_id`. */
export interface MatchupRow {
  hero_id: number;
  games_played: number;
  /** Victorias del héroe consultado (no de hero_id). */
  wins: number;
}

/** /heroes/{id}/itemPopularity: id de ítem → nº de compras en cada fase. */
export interface ItemPopularity {
  start_game_items: Record<string, number>;
  early_game_items: Record<string, number>;
  mid_game_items: Record<string, number>;
  late_game_items: Record<string, number>;
}

/** Fila de /heroes/{id}/durations: duration_bin en segundos (inicio del tramo). */
export interface DurationRow {
  duration_bin: number;
  games_played: number;
  wins: number;
}

export interface RecentMatch {
  match_id: number;
  player_slot: number;
  radiant_win: boolean;
  duration: number;
  hero_id: number;
  start_time: number;
  kills: number;
  deaths: number;
  assists: number;
  gold_per_min: number;
  xp_per_min: number;
  last_hits: number;
  lane_role?: number | null;
}

export interface Benchmark {
  raw: number;
  /** Percentil frente a otros jugadores del mismo héroe (0..1). */
  pct: number;
}

export interface MatchPlayer {
  account_id?: number | null;
  player_slot: number;
  hero_id: number;
  isRadiant: boolean;
  win?: number;
  personaname?: string | null;
  kills: number;
  deaths: number;
  assists: number;
  last_hits: number;
  denies: number;
  gold_per_min: number;
  xp_per_min: number;
  hero_damage?: number;
  tower_damage?: number;
  hero_healing?: number;
  level?: number;
  net_worth?: number;
  lane_role?: number | null;
  is_roaming?: boolean | null;
  obs_placed?: number | null;
  sen_placed?: number | null;
  teamfight_participation?: number | null;
  stuns?: number | null;
  lh_t?: number[] | null;
  purchase_log?: { time: number; key: string }[] | null;
  benchmarks?: Record<string, Benchmark> | null;
}

export interface MatchDetail {
  match_id: number;
  duration: number;
  radiant_win: boolean;
  start_time: number;
  game_mode: number;
  patch?: number;
  radiant_score?: number;
  dire_score?: number;
  /** Presente cuando la partida fue parseada (tiene repetición analizada). */
  version?: number | null;
  players: MatchPlayer[];
}

/** /players/{account_id} (lo que usamos). */
export interface PlayerProfile {
  profile?: {
    account_id: number;
    personaname?: string | null;
    avatarmedium?: string | null;
    avatarfull?: string | null;
  } | null;
  /** Medalla: decenas = medalla (1 Heraldo … 8 Inmortal), unidades = estrellas. */
  rank_tier?: number | null;
  leaderboard_rank?: number | null;
}

export interface StatsProvider {
  readonly name: string;
  getHeroStats(): Promise<HeroStatsRow[]>;
  getMatchups(heroId: number): Promise<MatchupRow[]>;
  getItemPopularity(heroId: number): Promise<ItemPopularity>;
  getDurations(heroId: number): Promise<DurationRow[]>;
  getRecentMatches(accountId: number): Promise<RecentMatch[]>;
  getPlayer(accountId: number): Promise<PlayerProfile>;
  getMatch(matchId: number): Promise<MatchDetail>;
  /** Pide al proveedor que analice la repetición (si lo soporta). */
  requestParse?(matchId: number): Promise<void>;
}

/** Valve: /datafeed/patchnoteslist */
export interface PatchListItem {
  patch_number: string;
  patch_name: string;
  patch_timestamp: number;
}

export interface PatchNoteLine {
  indent_level?: number;
  note: string;
}

export interface PatchNotes {
  patch_number: string;
  patch_name: string;
  patch_timestamp: number;
  general_notes?: { title?: string; generic?: PatchNoteLine[] }[];
  items?: { ability_id: number; ability_notes?: PatchNoteLine[] }[];
  neutral_items?: { ability_id: number; ability_notes?: PatchNoteLine[] }[];
  heroes?: {
    hero_id: number;
    hero_notes?: PatchNoteLine[];
    abilities?: { ability_id: number; ability_notes?: PatchNoteLine[] }[];
    talent_notes?: PatchNoteLine[];
    subsections?: { abilities?: { ability_id: number; ability_notes?: PatchNoteLine[] }[]; general_notes?: PatchNoteLine[] }[];
  }[];
}

/** dotaconstants (formato reducido de lo que usamos). */
export interface ConstHero {
  id: number;
  name: string;
  localized_name: string;
  primary_attr: string;
  attack_type: string;
  roles: string[];
  img: string;
  icon: string;
  aliases?: string[];
}

export interface ConstItem {
  id: number;
  dname?: string;
  cost?: number | null;
  qual?: string;
  img?: string;
  components?: string[] | null;
}

export interface ConstAbility {
  dname?: string;
  dmg_type?: string;
  behavior?: string | string[];
}
