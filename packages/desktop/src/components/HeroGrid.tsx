import type { HeroInfo } from "@dota-coach/core";
import { memo } from "react";

const ATTRS = [
  { key: "str", label: "Fuerza", color: "text-[#e0503c]" },
  { key: "agi", label: "Agilidad", color: "text-[#5fbf45]" },
  { key: "int", label: "Inteligencia", color: "text-[#3fa7e0]" },
  { key: "all", label: "Universal", color: "text-gold" },
] as const;

interface Props {
  heroes: HeroInfo[];
  taken: Set<number>;
  allies: Set<number>;
  recommended: Set<number>;
  onPick: (hero: HeroInfo) => void;
  onPickEnemy: (hero: HeroInfo) => void;
}

/**
 * Grilla de héroes agrupada por atributo, como en el cliente. Clic = al slot activo;
 * clic derecho = al equipo rival. Los ya elegidos se ven apagados; los recomendados,
 * con borde dorado.
 */
export const HeroGrid = memo(function HeroGrid({ heroes, taken, allies, recommended, onPick, onPickEnemy }: Props) {
  return (
    <div className="grid grid-cols-4 gap-4">
      {ATTRS.map((attr) => {
        const list = heroes.filter((h) => h.primaryAttr === attr.key);
        return (
          <section key={attr.key} className="min-w-0">
            <h3 className={`mb-2 font-display text-xs tracking-[0.2em] uppercase ${attr.color}`}>
              {attr.label} <span className="text-ink-500">{list.length}</span>
            </h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-1">
              {list.map((h) => {
                const isTaken = taken.has(h.id);
                const rec = recommended.has(h.id);
                return (
                  <button
                    key={h.id}
                    type="button"
                    title={`${h.name} — ${h.roles.join(", ")}\nClic: al slot activo · Clic derecho: al rival`}
                    disabled={isTaken}
                    onClick={() => onPick(h)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!isTaken) onPickEnemy(h);
                    }}
                    className={`group relative overflow-hidden rounded-sm ring-1 transition outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                      isTaken
                        ? `cursor-default opacity-25 grayscale ${allies.has(h.id) ? "ring-radiant" : "ring-dire"}`
                        : rec
                          ? "ring-2 ring-gold hover:brightness-125"
                          : "ring-ink-700 hover:z-10 hover:scale-110 hover:ring-ink-300"
                    }`}
                  >
                    <img src={h.img} alt={h.name} loading="lazy" draggable={false} className="aspect-[16/9] w-full object-cover" />
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-ink-950/85 px-0.5 text-[9px] leading-3 opacity-0 transition group-hover:opacity-100">
                      {h.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
});
