import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

export const POSITION_NAMES: Record<number, string> = {
  1: "Carry (safelane)",
  2: "Mid",
  3: "Offlane",
  4: "Soft support",
  5: "Hard support",
};

/** Nombres cortos, para los slots del tablero. */
export const POSITION_SHORT: Record<number, string> = { 1: "Carry", 2: "Mid", 3: "Offlane", 4: "Soft sup", 5: "Hard sup" };

interface Props {
  label: string;
  value: number[];
  onChange: (positions: number[]) => void;
  /** Cuántas se pueden marcar a la vez (1 = selección simple). */
  max?: number;
  /** Posiciones ya ocupadas por tu equipo (se ven tachadas). */
  disabled?: Set<number>;
}

/**
 * Selector de posiciones (1-5) con el ToggleGroup de Base UI. Con `max` > 1 se pueden
 * marcar varias; si se pasa del máximo, se suelta la más antigua.
 */
export function PositionPicker({ label, value, onChange, max = 1, disabled }: Props) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs tracking-wider text-ink-300 uppercase">{label}</span>
      <ToggleGroup
        aria-label={label}
        multiple={max > 1}
        value={value.map(String)}
        onValueChange={(v) => onChange(v.map(Number).slice(-max))}
        className="flex gap-1"
      >
        {[1, 2, 3, 4, 5].map((p) => (
          <Toggle
            key={p}
            value={String(p)}
            disabled={disabled?.has(p)}
            title={disabled?.has(p) ? `${POSITION_NAMES[p]} (ya elegida)` : POSITION_NAMES[p]}
            aria-label={`Posición ${p}: ${POSITION_NAMES[p]}`}
            className="flex size-9 items-center justify-center rounded-md bg-ink-850 font-display text-sm text-ink-300 ring-1 ring-ink-600 transition outline-none hover:text-ink-100 hover:ring-ink-400 focus-visible:ring-gold data-disabled:cursor-not-allowed data-disabled:text-ink-600 data-disabled:line-through data-disabled:hover:ring-ink-600 data-pressed:bg-gold-dim data-pressed:text-gold data-pressed:ring-gold"
          >
            {p}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}
