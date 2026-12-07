import type { ConstHero, MatchupRow } from "../src/api/types";
import { toHeroInfo } from "../src/heroes";
import { buildProfile, type HeroProfile } from "../src/recommender/roles";

/** Héroe sintético para tests. */
export function hero(id: number, key: string, roles: string[], attr = "str", aliases: string[] = []): ConstHero {
  return {
    id,
    name: `npc_dota_hero_${key}`,
    localized_name: key.split("_").map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" "),
    primary_attr: attr,
    attack_type: "Melee",
    roles,
    img: `/img/${key}.png?`,
    icon: `/icon/${key}.png?`,
    aliases,
  };
}

export function profile(h: ConstHero, damage = { physical: 0.5, magical: 0.5, pure: 0 }): HeroProfile {
  return buildProfile(toHeroInfo(h), damage);
}

export const HEROES = {
  axe: hero(2, "axe", ["Initiator", "Durable", "Disabler", "Carry"]),
  cm: hero(5, "crystal_maiden", ["Support", "Disabler", "Nuker"], "int", ["cm"]),
  am: hero(1, "antimage", ["Carry", "Escape", "Nuker"], "agi", ["am"]),
  lion: hero(26, "lion", ["Support", "Disabler", "Nuker", "Initiator"], "int"),
  pudge: hero(14, "pudge", ["Disabler", "Initiator", "Durable", "Nuker"]),
  sniper: hero(35, "sniper", ["Carry", "Nuker"], "agi"),
  jugg: hero(8, "juggernaut", ["Carry", "Pusher", "Escape"], "agi"),
  oracle: hero(111, "oracle", ["Support", "Nuker", "Disabler", "Escape"], "int"),
  // dotaconstants todavía le da el rol Support, aunque casi nunca se juega de soporte.
  wk: hero(42, "skeleton_king", ["Carry", "Support", "Durable", "Disabler", "Initiator"]),
  lina: hero(25, "lina", ["Support", "Carry", "Nuker", "Disabler"], "int"),
};

/** Filas de matchups del enemigo: [heroId, partidas, victorias DEL ENEMIGO]. */
export function rows(...r: [number, number, number][]): MatchupRow[] {
  return r.map(([hero_id, games_played, wins]) => ({ hero_id, games_played, wins }));
}
