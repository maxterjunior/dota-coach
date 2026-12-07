import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

const POSITIONS = [
  { value: "1", label: "1", title: "Carry (safelane)" },
  { value: "2", label: "2", title: "Mid" },
  { value: "3", label: "3", title: "Offlane" },
  { value: "4", label: "4", title: "Soft support" },
  { value: "5", label: "5", title: "Hard support" },
];

/** Selector de tu posición (1-5). Volver a pulsar la activa la quita. */
export function PositionPicker({ value, onChange }: { value: number | null; onChange: (p: number | null) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs tracking-wider text-ink-300 uppercase">Tu posición</span>
      <ToggleGroup
        aria-label="Tu posición"
        value={value ? [String(value)] : []}
        onValueChange={(v) => onChange(v[0] ? Number(v[0]) : null)}
        className="flex gap-1"
      >
        {POSITIONS.map((p) => (
          <Toggle
            key={p.value}
            value={p.value}
            title={p.title}
            aria-label={`Posición ${p.label}: ${p.title}`}
            className="flex size-9 items-center justify-center rounded-md bg-ink-850 font-display text-sm text-ink-300 ring-1 ring-ink-600 transition outline-none hover:text-ink-100 hover:ring-ink-400 focus-visible:ring-gold data-pressed:bg-gold-dim data-pressed:text-gold data-pressed:ring-gold"
          >
            {p.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}
