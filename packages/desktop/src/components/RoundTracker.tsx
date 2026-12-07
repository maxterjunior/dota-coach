import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import type { DraftMode } from "../lib/useDraft";

/** Interruptor entre modo libre y modo rondas. */
export function ModeSwitch({ mode, onChange }: { mode: DraftMode; onChange: (m: DraftMode) => void }) {
  const opts: { value: DraftMode; label: string; title: string }[] = [
    { value: "libre", label: "Libre", title: "Recomienda un pick para tu posición" },
    { value: "rondas", label: "Rondas 2-2-1", title: "Draft de All Pick por rondas: parejas para tu equipo" },
  ];
  return (
    <ToggleGroup
      aria-label="Modo de draft"
      value={[mode]}
      onValueChange={(v) => v[0] && onChange(v[0] as DraftMode)}
      className="flex rounded-md bg-ink-850 p-0.5 ring-1 ring-ink-600"
    >
      {opts.map((o) => (
        <Toggle
          key={o.value}
          value={o.value}
          title={o.title}
          className="rounded px-3 py-1.5 text-xs font-medium text-ink-300 transition outline-none hover:text-ink-100 focus-visible:ring-1 focus-visible:ring-gold data-pressed:bg-ink-600 data-pressed:text-gold"
        >
          {o.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

const STEPS = [
  { round: 1, label: "Ronda 1", picks: 2 },
  { round: 2, label: "Ronda 2", picks: 2 },
  { round: 3, label: "Last pick", picks: 1 },
];

/** Muestra en qué ronda va el draft y qué hacer ahora. */
export function RoundTracker({ allies, enemies, round, picksNeeded }: { allies: number; enemies: number; round: number; picksNeeded: number }) {
  const done = allies >= 5;
  // Picks rivales que deberían estar revelados: los de las rondas ya terminadas por tu equipo.
  const expectedEnemies = allies >= 4 ? 4 : allies >= 2 ? 2 : 0;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md bg-ink-850/70 px-3 py-2 ring-1 ring-ink-700">
      <ol className="flex items-center gap-1.5">
        {STEPS.map((s, i) => {
          const state = done || s.round < round ? "done" : s.round === round ? "current" : "next";
          return (
            <li key={s.round} className="flex items-center gap-1.5">
              {i > 0 && <span className="h-px w-4 bg-ink-600" />}
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase ${
                  state === "current" ? "bg-gold-dim text-gold ring-1 ring-gold/60" : state === "done" ? "text-radiant" : "text-ink-500"
                }`}
              >
                {state === "done" ? "✓ " : ""}
                {s.label} · {s.picks}
              </span>
            </li>
          );
        })}
      </ol>
      <span className="text-[12px] text-ink-300">
        {done
          ? "Draft completo."
          : enemies < expectedEnemies
            ? `Agrega los ${expectedEnemies - enemies} pick(s) que reveló el rival (clic derecho en la grilla) antes de seguir.`
            : `Marca ${picksNeeded === 1 ? "la posición" : `las ${picksNeeded} posiciones`} que pickea tu equipo y elige en el panel.`}
      </span>
    </div>
  );
}
