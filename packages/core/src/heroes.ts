import type { ConstHero } from "./api/types";
import aliasesJson from "./data/aliases.json" with { type: "json" };
import { HeroNotFoundError } from "./errors";

/** Información de un héroe que usa el resto del código. */
export interface HeroInfo {
  id: number;
  /** Nombre interno sin prefijo: "antimage". */
  key: string;
  name: string;
  primaryAttr: string;
  attackType: string;
  roles: string[];
  /** URL completa de la imagen en el CDN de Steam. */
  img: string;
  icon: string;
}

export const STEAM_CDN = "https://cdn.cloudflare.steamstatic.com";

export function toHeroInfo(h: ConstHero): HeroInfo {
  return {
    id: h.id,
    key: h.name.replace("npc_dota_hero_", ""),
    name: h.localized_name,
    primaryAttr: h.primary_attr,
    attackType: h.attack_type,
    roles: h.roles ?? [],
    img: STEAM_CDN + h.img.replace(/\?$/, ""),
    icon: STEAM_CDN + h.icon.replace(/\?$/, ""),
  };
}

/** Normaliza para comparar: minúsculas, sin acentos ni símbolos. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Índice de héroes que resuelve nombres en inglés, nombres internos y alias
 * ("am", "wr", "pa"...). Orden de búsqueda: exacto → prefijo único → parecido (Levenshtein ≤ 2).
 */
export class HeroIndex {
  private byId = new Map<number, HeroInfo>();
  private byKey = new Map<string, HeroInfo>();
  private lookup = new Map<string, HeroInfo>();

  constructor(heroes: ConstHero[], extraAliases: Record<string, string> = aliasesJson as Record<string, string>) {
    for (const h of heroes) {
      const info = toHeroInfo(h);
      this.byId.set(info.id, info);
      this.byKey.set(info.key, info);
      this.lookup.set(normalize(info.name), info);
      this.lookup.set(normalize(info.key), info);
      for (const a of h.aliases ?? []) if (!this.lookup.has(normalize(a))) this.lookup.set(normalize(a), info);
    }
    for (const [alias, key] of Object.entries(extraAliases)) {
      if (alias.startsWith("_")) continue;
      const info = this.byKey.get(key);
      if (info && !this.lookup.has(normalize(alias))) this.lookup.set(normalize(alias), info);
    }
  }

  all(): HeroInfo[] {
    return [...this.byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  byHeroId(id: number): HeroInfo | undefined {
    return this.byId.get(id);
  }

  byHeroKey(key: string): HeroInfo | undefined {
    return this.byKey.get(key);
  }

  /** Nombre legible a partir del id (o "Héroe #id" si no existe). */
  nameOf(id: number): string {
    return this.byId.get(id)?.name ?? `Héroe #${id}`;
  }

  resolve(query: string): HeroInfo {
    const q = normalize(query);
    if (!q) throw new HeroNotFoundError(query, []);
    const exact = this.lookup.get(q);
    if (exact) return exact;

    const prefixed = new Set<HeroInfo>();
    for (const [k, h] of this.lookup) if (k.startsWith(q)) prefixed.add(h);
    if (prefixed.size === 1) return [...prefixed][0]!;

    const scored = [...this.lookup.entries()]
      .map(([k, h]) => ({ h, d: levenshtein(q, k) }))
      .sort((a, b) => a.d - b.d);
    const best = scored[0];
    const second = scored.find((s) => s.h !== best?.h);
    if (best && best.d <= 2 && (!second || second.d > best.d)) return best.h;

    const suggestions = [...new Set([...prefixed].map((h) => h.name).concat(scored.slice(0, 8).map((s) => s.h.name)))].slice(0, 3);
    throw new HeroNotFoundError(query, suggestions);
  }
}

function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}
