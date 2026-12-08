import type { ConstItem, ItemPopularity } from "./api/types";
import situationalJson from "./data/situational.json" with { type: "json" };
import { analyzeTeam } from "./recommender/analyzeDraft";
import type { HeroProfile } from "./recommender/roles";
import type { Weights } from "./recommender/weights";

/**
 * Sugerencia de build:
 *  - Ítems por fase (inicio, early, mid, late) = los más comprados por jugadores de ese
 *    héroe según /heroes/{id}/itemPopularity de OpenDota.
 *  - Situacionales = reglas de data/situational.json evaluadas contra el draft enemigo
 *    (tipo de daño dominante, héroes concretos, cantidad de control).
 */
export interface BuildItem {
  key: string;
  name: string;
  cost: number | null;
  /** Veces que se compró en esa fase en la muestra. */
  count: number;
  img?: string;
}

export interface SituationalItem {
  key: string;
  name: string;
  cost: number | null;
  reasons: string[];
}

export interface BuildSuggestion {
  phases: { start: BuildItem[]; early: BuildItem[]; mid: BuildItem[]; late: BuildItem[] };
  situational: SituationalItem[];
  role: "core" | "support";
  sampleSize: number;
}

/** Consumibles y ítems de utilidad que no aportan como "build" pasado el inicio. */
const CONSUMABLES = new Set([
  "tango", "flask", "clarity", "ward_observer", "ward_sentry", "ward_dispenser", "tpscroll", "dust",
  "smoke_of_deceit", "enchanted_mango", "faerie_fire", "blood_grenade", "branches", "famango", "tome_of_knowledge",
]);

/**
 * Piezas intermedias (componentes y objetos de la tienda secreta) que no tiene sentido
 * mostrar como "ítem de mid/late": Eaglesong, Ultimate Orb, Broadsword... Excepciones
 * que sí se compran como ítem final: Blink Dagger y Ghost Scepter.
 */
const FINAL_EXCEPTIONS = new Set(["blink", "ghost"]);
function isBuildingBlock(item: BuildItem, items: Record<string, ConstItem>): boolean {
  const qual = items[item.key]?.qual;
  return (qual === "component" || qual === "secret_shop") && !FINAL_EXCEPTIONS.has(item.key);
}

type Rule = {
  id: string;
  reason: string;
  when: { damage?: "magical" | "physical"; minShare?: number; heroes?: string[]; role?: string; minCount?: number };
  items: { key: string; for: "core" | "support" | "any" }[];
};

const STEAM_CDN = "https://cdn.cloudflare.steamstatic.com";

export interface BuildInput {
  hero: HeroProfile;
  popularity: ItemPopularity;
  items: Record<string, ConstItem>;
  itemIds: Record<string, string>;
  enemies: HeroProfile[];
  /** 1..5 si se conoce; si no, se deduce de los roles. */
  position?: number;
  weights: Weights;
  /** Ítems que ya no existen en el parche actual (ver removedItems.ts): nunca se sugieren. */
  unavailable?: Set<string>;
}

export function heroRole(hero: HeroProfile, position?: number): "core" | "support" {
  if (position) return position >= 4 ? "support" : "core";
  return hero.hero.roles.includes("Support") && !hero.hero.roles.includes("Carry") ? "support" : "core";
}

export function suggestBuild(input: BuildInput): BuildSuggestion {
  const role = heroRole(input.hero, input.position);
  const toItem = (id: string, count: number): BuildItem | null => {
    const key = input.itemIds[id];
    if (!key || input.unavailable?.has(key)) return null;
    const c = input.items[key];
    if (!c) return null;
    return { key, name: c.dname ?? key, cost: c.cost ?? null, count, img: c.img ? STEAM_CDN + c.img.split("?")[0] : undefined };
  };
  const top = (bucket: Record<string, number>, n: number, filter: (i: BuildItem) => boolean) =>
    Object.entries(bucket)
      .map(([id, count]) => toItem(id, count))
      .filter((i): i is BuildItem => !!i && filter(i))
      .sort((a, b) => b.count - a.count)
      .slice(0, n);

  const p = input.popularity;
  const start = top(p.start_game_items, 6, () => true);
  const early = top(p.early_game_items, 5, (i) => !CONSUMABLES.has(i.key));
  const mid = top(p.mid_game_items, 5, (i) => !CONSUMABLES.has(i.key) && (i.cost ?? 0) >= 1000 && !isBuildingBlock(i, input.items));
  // Un ítem que ya aparece en mid no se repite en late (se compra una sola vez).
  const midKeys = new Set(mid.map((i) => i.key));
  const late = top(
    p.late_game_items,
    5,
    (i) => !CONSUMABLES.has(i.key) && !midKeys.has(i.key) && (i.cost ?? 0) >= 2000 && !isBuildingBlock(i, input.items),
  );
  const phases = { start, early, mid, late };
  const sampleSize = Object.values(p.start_game_items).reduce((a, b) => a + b, 0);

  // Situacionales según el draft enemigo.
  const inBuild = new Set([...phases.mid, ...phases.late].map((i) => i.key));
  const situational = new Map<string, SituationalItem>();
  if (input.enemies.length) {
    const enemyTeam = analyzeTeam(input.enemies, new Map(), input.weights);
    const enemyKeys = new Set(input.enemies.map((e) => e.hero.key));
    for (const rule of (situationalJson as { rules: Rule[] }).rules) {
      const reason = ruleMatches(rule, enemyTeam.damage, enemyKeys, input.enemies);
      if (!reason) continue;
      for (const it of rule.items) {
        if (it.for !== "any" && it.for !== role) continue;
        if (inBuild.has(it.key) || input.unavailable?.has(it.key)) continue;
        const c = input.items[it.key];
        if (!c) continue;
        const existing = situational.get(it.key);
        if (existing) existing.reasons.push(reason);
        else situational.set(it.key, { key: it.key, name: c.dname ?? it.key, cost: c.cost ?? null, reasons: [reason] });
      }
    }
  }

  return {
    phases,
    // Primero los que responden a más amenazas a la vez.
    situational: [...situational.values()].sort((a, b) => b.reasons.length - a.reasons.length).slice(0, 8),
    role,
    sampleSize,
  };
}

function ruleMatches(
  rule: Rule,
  damage: { physical: number; magical: number; pure: number },
  enemyKeys: Set<string>,
  enemies: HeroProfile[],
): string | null {
  const w = rule.when;
  if (w.damage) {
    const share = damage[w.damage];
    return share >= (w.minShare ?? 0.5) ? `${rule.reason} (${Math.round(share * 100)}%)` : null;
  }
  if (w.heroes) {
    const hits = enemies.filter((e) => w.heroes!.includes(e.hero.key)).map((e) => e.hero.name);
    return hits.length && enemyKeys.size ? `${rule.reason}: ${hits.join(", ")}` : null;
  }
  if (w.role) {
    const n = enemies.filter((e) => e.hero.roles.includes(w.role!)).length;
    return n >= (w.minCount ?? 1) ? `${rule.reason} (${n} héroes)` : null;
  }
  return null;
}
