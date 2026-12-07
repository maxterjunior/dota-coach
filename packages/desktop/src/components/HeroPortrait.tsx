import type { HeroInfo } from "@dota-coach/core";

/** Retrato del héroe desde el CDN de Steam (el mismo que usa OpenDota). */
export function HeroPortrait({ hero, className = "" }: { hero: HeroInfo; className?: string }) {
  return (
    <img
      src={hero.img}
      alt={hero.name}
      loading="lazy"
      draggable={false}
      className={`aspect-[16/9] w-full object-cover ${className}`}
    />
  );
}
