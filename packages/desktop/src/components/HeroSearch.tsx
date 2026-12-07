import { Combobox } from "@base-ui/react/combobox";
import { normalize, type HeroInfo } from "@dota-coach/core";
import { useState } from "react";

interface Props {
  heroes: HeroInfo[];
  taken: Set<number>;
  onPick: (hero: HeroInfo) => void;
  placeholder?: string;
  /** Clases de ancho, p. ej. "w-72" (por defecto) o "w-full". */
  widthClass?: string;
}

/**
 * Buscador de héroes (Combobox de Base UI). Busca por nombre o nombre interno,
 * sin importar mayúsculas, espacios ni guiones. Al elegir, se vacía para la siguiente búsqueda.
 */
export function HeroSearch({ heroes, taken, onPick, placeholder = "Buscar héroe… (Enter para elegir)", widthClass = "w-72" }: Props) {
  const [query, setQuery] = useState("");
  return (
    <Combobox.Root
      items={heroes}
      value={null}
      inputValue={query}
      onInputValueChange={setQuery}
      onValueChange={(hero) => {
        if (hero && !taken.has((hero as HeroInfo).id)) onPick(hero as HeroInfo);
        setQuery("");
      }}
      itemToStringLabel={(h: HeroInfo) => h.name}
      isItemEqualToValue={(a: HeroInfo, b: HeroInfo) => a.id === b.id}
      filter={(h: HeroInfo, q: string) => {
        const n = normalize(q);
        return !n || normalize(h.name).includes(n) || normalize(h.key).includes(n);
      }}
      autoHighlight
      limit={12}
    >
      <Combobox.InputGroup className={`relative flex h-9 ${widthClass} items-center rounded-md bg-ink-850 ring-1 ring-ink-600 focus-within:ring-gold`}>
        <svg viewBox="0 0 16 16" className="ml-2.5 size-4 shrink-0 text-ink-400" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" />
        </svg>
        <Combobox.Input
          placeholder={placeholder}
          className="h-full w-full bg-transparent px-2 text-sm text-ink-100 outline-none placeholder:text-ink-400"
        />
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={6} className="z-50 outline-none">
          <Combobox.Popup className="w-[var(--anchor-width)] overflow-hidden rounded-md bg-ink-800 shadow-2xl ring-1 ring-ink-600 transition-[opacity,scale] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <Combobox.Empty>
              <div className="px-3 py-3 text-sm text-ink-300">No hay héroes con ese nombre.</div>
            </Combobox.Empty>
            <Combobox.List className="max-h-80 overflow-y-auto py-1 outline-none data-empty:p-0">
              {(hero: HeroInfo) => (
                <Combobox.Item
                  key={hero.id}
                  value={hero}
                  disabled={taken.has(hero.id)}
                  className="flex cursor-default items-center gap-2.5 px-2 py-1.5 text-sm outline-none select-none data-disabled:opacity-35 data-highlighted:bg-ink-700"
                >
                  <img src={hero.icon} alt="" className="size-6" />
                  <span className="flex-1">{hero.name}</span>
                  {taken.has(hero.id) && <span className="text-[10px] text-ink-400 uppercase">elegido</span>}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
