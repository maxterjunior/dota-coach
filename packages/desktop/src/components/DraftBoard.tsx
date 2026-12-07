import type { HeroInfo } from "@dota-coach/core";
import type { DraftState, Team } from "../lib/useDraft";
import { HeroPortrait } from "./HeroPortrait";
import { POSITION_NAMES, POSITION_SHORT } from "./PositionPicker";

interface Props {
  state: DraftState;
  heroById: Map<number, HeroInfo>;
  onActivate: (team: Team, index: number) => void;
  onClear: (team: Team, index: number) => void;
  /** Mueve al aliado del slot `index` a otra posición (intercambia si estaba ocupada). */
  onMoveAlly: (index: number, toPosition: number) => void;
}

const TEAM_STYLE = {
  allies: { label: "Tu equipo", text: "text-radiant", ring: "ring-radiant", bar: "bg-radiant", glow: "shadow-[0_0_18px_rgb(111_174_63/0.35)]" },
  enemies: { label: "Rival", text: "text-dire", ring: "ring-dire", bar: "bg-dire", glow: "shadow-[0_0_18px_rgb(208_69_47/0.35)]" },
} as const;

function TeamRow({ team, ...p }: Props & { team: Team }) {
  const st = TEAM_STYLE[team];
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className={`flex items-center gap-2 font-display text-xs tracking-[0.25em] uppercase ${st.text}`}>
        <span className={`h-px w-6 ${st.bar}`} />
        {st.label}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {p.state[team].map((id, i) => {
          const hero = id != null ? p.heroById.get(id) : undefined;
          // En tu equipo, el slot solo se resalta si lo marcaste: si no, el aliado va a su posición más probable.
          const active = p.state.active?.team === team && p.state.active.index === i && (team === "enemies" || !!p.state.active.manual);
          return (
            <div
              key={i}
              role="button"
              tabIndex={0}
              aria-label={
                team === "allies"
                  ? hero
                    ? `${hero.name}, posición ${i + 1}`
                    : `Posición ${i + 1} (${POSITION_NAMES[i + 1]}) vacía`
                  : hero
                    ? `${hero.name}, clic para activar`
                    : `Slot ${i + 1} vacío`
              }
              onClick={() => p.onActivate(team, i)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && p.onActivate(team, i)}
              className={`group relative overflow-hidden rounded-md bg-ink-800 ring-1 transition outline-none ${
                active ? `${st.ring} ring-2 ${st.glow}` : "ring-ink-600 hover:ring-ink-400"
              } focus-visible:ring-gold`}
            >
              {hero ? (
                <>
                  <HeroPortrait hero={hero} />
                  {team === "allies" && (
                    <select
                      value={i + 1}
                      aria-label={`Posición de ${hero.name}`}
                      title="Cambiar la posición (si está ocupada, se intercambian)"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      onChange={(e) => p.onMoveAlly(i, Number(e.target.value))}
                      className="absolute top-1 left-1 cursor-pointer appearance-none rounded bg-ink-950/85 px-1 font-display text-[10px] text-gold ring-1 ring-transparent outline-none hover:ring-gold/60 focus-visible:ring-gold"
                    >
                      {[1, 2, 3, 4, 5].map((pos) => (
                        <option key={pos} value={pos} className="bg-ink-900 text-ink-100">
                          P{pos} · {POSITION_SHORT[pos]}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-ink-950/95 to-transparent px-1.5 pt-4 pb-1 text-[11px] font-medium">
                    {hero.name}
                  </div>
                  <button
                    type="button"
                    aria-label={`Quitar ${hero.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      p.onClear(team, i);
                    }}
                    className="absolute top-1 right-1 flex size-5 items-center justify-center rounded bg-ink-950/80 text-ink-200 opacity-0 transition group-hover:opacity-100 hover:text-white focus-visible:opacity-100"
                  >
                    ×
                  </button>
                </>
              ) : (
                <div className="flex aspect-[16/9] flex-col items-center justify-center gap-0.5 text-ink-500">
                  {team === "allies" ? (
                    <>
                      <span className={`font-display text-sm ${active ? st.text : "text-ink-400"}`}>
                        {active ? "▼ " : ""}Pos {i + 1}
                      </span>
                      <span className="text-[10px] tracking-wide uppercase">{POSITION_SHORT[i + 1]}</span>
                    </>
                  ) : (
                    <span className={`text-lg ${active ? st.text : ""}`}>{active ? "▼" : "+"}</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DraftBoard(props: Props) {
  return (
    <div className="flex items-end gap-5">
      <TeamRow team="allies" {...props} />
      <div className="pb-6 font-display text-sm tracking-widest text-gold">VS</div>
      <TeamRow team="enemies" {...props} />
    </div>
  );
}
