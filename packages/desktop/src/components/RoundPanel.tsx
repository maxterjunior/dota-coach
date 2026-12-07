import type { HeroInfo, Recommendation, RoundResult } from "@dota-coach/core";
import { HeroPortrait } from "./HeroPortrait";
import { POSITION_NAMES } from "./PositionPicker";

interface Props {
  round: RoundResult | null;
  roundNumber: number;
  picksNeeded: number;
  positionsChosen: number;
  loading: boolean;
  heroById: Map<number, HeroInfo>;
  onPickPair: (picks: { heroId: number; position: number }[]) => void;
}

const ROUND_TITLE: Record<number, string> = { 1: "Ronda 1 · picks seguros", 2: "Ronda 2", 3: "Last pick · counter" };

function MiniHero({ hero, position }: { hero?: HeroInfo; position: number }) {
  return (
    <div className="relative min-w-0 flex-1 overflow-hidden rounded-sm ring-1 ring-ink-600">
      {hero && <HeroPortrait hero={hero} />}
      <span className="absolute top-0 left-0 bg-ink-950/85 px-1 font-display text-[10px] text-gold">P{position}</span>
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-ink-950/95 to-transparent px-1 pt-3 text-[11px] font-medium">
        {hero?.name}
      </span>
    </div>
  );
}

/** Panel del modo rondas: parejas recomendadas y alternativas por posición. */
export function RoundPanel(p: Props) {
  if (p.picksNeeded === 0) return <p className="text-sm text-ink-400">Tu equipo ya está completo.</p>;
  if (p.positionsChosen !== p.picksNeeded) {
    return (
      <p className="rounded bg-ink-850 px-3 py-2.5 text-sm text-ink-300 ring-1 ring-ink-700">
        Marca {p.picksNeeded === 1 ? "la posición" : `las ${p.picksNeeded} posiciones`} que va a pickear tu equipo en esta ronda
        (arriba, en «Posiciones de la ronda»).
      </p>
    );
  }
  if (!p.round) return p.loading ? <p className="animate-pulse text-sm text-ink-400">Buscando la mejor combinación…</p> : null;
  const max = Math.max(...p.round.suggestions.map((s) => s.score), 0.01);

  return (
    <div className="space-y-4">
      <ol className="space-y-2">
        {p.round.suggestions.map((s, i) => (
          <li key={s.picks.map((x) => x.rec.heroId).join("-")} className="rounded-md bg-ink-850 p-2 ring-1 ring-ink-700">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-display text-[11px] text-gold">#{i + 1}</span>
              <span className="font-mono text-xs text-gold">{s.score.toFixed(2)}</span>
            </div>
            <div className="flex gap-1.5">
              {s.picks.map((x) => (
                <MiniHero key={x.rec.heroId} hero={p.heroById.get(x.rec.heroId)} position={x.position} />
              ))}
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-700">
              <div className="h-full bg-gradient-to-r from-gold-dim to-gold" style={{ width: `${Math.max(4, (s.score / max) * 100)}%` }} />
            </div>
            <ul className="mt-2 space-y-0.5 text-[12px] leading-snug text-ink-300">
              {s.reasons.map((r) => (
                <li key={r} className="text-ink-200">· {r}</li>
              ))}
              {s.picks.flatMap((x) =>
                x.rec.reasons
                  .filter((r) => !r.startsWith("Cubre"))
                  .slice(0, 2)
                  .map((r) => (
                    <li key={x.rec.heroId + r} className={r.startsWith("Ojo") ? "text-dire/90" : ""}>
                      · <span className="text-ink-200">{x.rec.name}:</span> {r}
                    </li>
                  )),
              )}
            </ul>
            <button
              type="button"
              onClick={() => p.onPickPair(s.picks.map((x) => ({ heroId: x.rec.heroId, position: x.position })))}
              className="mt-2 w-full rounded bg-radiant-dim py-1 text-[12px] font-medium text-radiant ring-1 ring-radiant/40 hover:bg-radiant/25"
            >
              {s.picks.length > 1 ? "Elegir pareja" : "Elegir"}
            </button>
          </li>
        ))}
      </ol>

      {p.round.byPosition.length > 1 && (
        <div className="space-y-2">
          <h3 className="text-[11px] tracking-wider text-ink-400 uppercase">Alternativas por posición</h3>
          {p.round.byPosition.map((b) => (
            <div key={b.position}>
              <div className="mb-1 text-[11px] text-ink-300">
                Pos {b.position} · {POSITION_NAMES[b.position]}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {b.options.map((o: Recommendation) => {
                  const hero = p.heroById.get(o.heroId);
                  return (
                    <button
                      key={o.heroId}
                      type="button"
                      title={`${o.name} (${o.score.toFixed(2)})\n${o.reasons.join("\n")}\nClic: elegir para pos ${b.position}`}
                      onClick={() => p.onPickPair([{ heroId: o.heroId, position: b.position }])}
                      className="overflow-hidden rounded-sm ring-1 ring-ink-600 hover:ring-gold"
                    >
                      {hero && <HeroPortrait hero={hero} />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-ink-500">{ROUND_TITLE[p.roundNumber]}</p>
    </div>
  );
}
