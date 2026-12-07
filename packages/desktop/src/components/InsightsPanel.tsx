import { FUNCTION_LABELS, type HeroInfo, type ResultMeta, type TeamAnalysis } from "@dota-coach/core";
import type { Insights } from "../lib/useCoachData";
import { HeroPortrait } from "./HeroPortrait";
import { POSITION_NAMES } from "./PositionPicker";
import { RoundPanel } from "./RoundPanel";

interface Props extends Insights {
  heroById: Map<number, HeroInfo>;
  loading: boolean;
  analysisLoading: boolean;
  error: string | null;
  canPick: boolean;
  position: number | null;
  /** Posiciones de tu equipo sin héroe todavía. */
  openPositions: number[];
  /** Elige al héroe para tu equipo, en el slot de `position` si se indica. */
  onPick: (heroId: number, position?: number) => void;
  mode: "libre" | "rondas";
  roundNumber: number;
  picksNeeded: number;
  roundPositions: number[];
  onPickPair: (picks: { heroId: number; position: number }[]) => void;
}

/** 0,4 s · 85 ms */
const duration = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString("es", { maximumFractionDigits: 1 })} s`);

const pct = (x: number) => `${Math.round(x * 100)}%`;
const pp = (x: number) => `${x > 0 ? "+" : ""}${(x * 100).toFixed(1)} pp`;

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 font-display text-xs tracking-[0.25em] text-gold uppercase">{children}</h2>;
}

function ScoreBar({ value, max }: { value: number; max: number }) {
  const w = Math.max(4, Math.min(100, (value / Math.max(max, 0.01)) * 100));
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-ink-700">
      <div className="h-full rounded-full bg-gradient-to-r from-gold-dim to-gold" style={{ width: `${w}%` }} />
    </div>
  );
}

const CURVE: Record<TeamAnalysis["curveLabel"], string> = {
  early: "Fuerte en early",
  late: "Fuerte en late",
  equilibrado: "Equilibrado",
  "sin datos": "Sin datos",
};

function TeamSummary({ title, t, tone }: { title: string; t: TeamAnalysis; tone: "radiant" | "dire" }) {
  if (!t.heroes.length) return null;
  const color = tone === "radiant" ? "text-radiant" : "text-dire";
  return (
    <div className="rounded-md bg-ink-850 p-3 ring-1 ring-ink-700">
      <div className="mb-2 flex items-center justify-between">
        <span className={`text-xs font-semibold tracking-wider uppercase ${color}`}>{title}</span>
        <span className="text-[11px] text-ink-300">
          {CURVE[t.curveLabel]}
          {t.curveDelta != null && <span className="text-ink-500"> ({pp(t.curveDelta)})</span>}
        </span>
      </div>
      <div className="mb-2 flex flex-wrap gap-1">
        {t.covered.map((f) => (
          <span key={f} className="rounded bg-ink-700 px-1.5 py-0.5 text-[10px] text-ink-200">
            {FUNCTION_LABELS[f]}
          </span>
        ))}
        {t.missing.map((f) => (
          <span key={f} className="rounded px-1.5 py-0.5 text-[10px] text-ink-400 line-through decoration-dire/70 ring-1 ring-ink-700">
            {FUNCTION_LABELS[f]}
          </span>
        ))}
      </div>
      <div className="flex h-1.5 overflow-hidden rounded-full" title="Reparto de daño: físico / mágico / puro">
        <div className="bg-[#c9763a]" style={{ width: pct(t.damage.physical) }} />
        <div className="bg-[#4f8fd6]" style={{ width: pct(t.damage.magical) }} />
        <div className="bg-ink-200" style={{ width: pct(t.damage.pure) }} />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-ink-400">
        <span>Físico {pct(t.damage.physical)}</span>
        <span>Mágico {pct(t.damage.magical)}</span>
        <span>Puro {pct(t.damage.pure)}</span>
      </div>
    </div>
  );
}

function MetaFooter({ meta }: { meta: ResultMeta }) {
  return (
    <div className="space-y-1.5 border-t border-ink-700 pt-3 text-[11px] text-ink-400">
      <div>
        Parche <span className="text-ink-200">{meta.patch}</span>
        {meta.sampleSize != null && <> · muestra {meta.sampleSize.toLocaleString("es-ES")} partidas</>}
        {" · "}
        {meta.source}, {new Date(meta.dataFetchedAt).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}
      </div>
      {meta.warnings.map((w) => (
        <div key={w} className="rounded bg-gold-dim/30 px-2 py-1 text-gold/90">
          {w}
        </div>
      ))}
    </div>
  );
}

export function InsightsPanel(p: Props) {
  const max = Math.max(...p.recommendations.map((r) => r.score), 0.01);
  return (
    <aside className="flex h-full w-[380px] shrink-0 flex-col gap-5 overflow-y-auto border-l border-ink-700 bg-ink-900/80 p-4">
      <section>
        <div className="flex items-baseline justify-between">
          <SectionTitle>
            {p.mode === "rondas"
              ? `${p.picksNeeded > 1 ? "Parejas" : "Picks"} · ${p.roundNumber === 3 ? "last pick" : `ronda ${p.roundNumber}`}`
              : `Recomendaciones${p.position ? ` · pos ${p.position}` : p.openPositions.length < 5 ? ` · pos ${p.openPositions.join(", ")}` : ""}`}
          </SectionTitle>
          {p.loading ? (
            <span className="animate-pulse text-[11px] text-ink-400">calculando…</span>
          ) : (
            p.elapsedMs != null && (
              <span className="font-mono text-[11px] text-ink-400" title="Tiempo del cálculo, incluidas las descargas si faltaban datos en caché">
                {duration(p.elapsedMs)}
              </span>
            )
          )}
        </div>
        {p.error && <div className="mb-2 rounded bg-dire-dim/60 px-2 py-1.5 text-xs text-dire">{p.error}</div>}
        {p.mode === "rondas" ? (
          <RoundPanel
            round={p.round}
            roundNumber={p.roundNumber}
            picksNeeded={p.picksNeeded}
            positionsChosen={p.roundPositions.length}
            loading={p.loading}
            heroById={p.heroById}
            onPickPair={p.onPickPair}
          />
        ) : !p.canPick ? (
          <p className="text-sm text-ink-400">Tu equipo ya está completo.</p>
        ) : p.recommendations.length === 0 && !p.loading ? (
          <p className="text-sm text-ink-400">Sin recomendaciones para esta posición.</p>
        ) : (
          <ol className="space-y-2">
            {p.recommendations.map((r, i) => {
              const hero = p.heroById.get(r.heroId);
              return (
                <li key={r.heroId} className="rounded-md bg-ink-850 p-2 ring-1 ring-ink-700">
                  <div className="flex gap-2.5">
                    <div className="relative w-24 shrink-0 overflow-hidden rounded-sm">
                      {hero && <HeroPortrait hero={hero} />}
                      <span className="absolute top-0 left-0 bg-ink-950/80 px-1 font-display text-[11px] text-gold">{i + 1}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">
                          {r.name}
                          {!p.position && r.position && p.openPositions.length < 5 && (
                            <span className="ml-1.5 font-display text-[11px] font-normal text-gold" title={POSITION_NAMES[r.position]}>
                              pos {r.position}
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-xs text-gold">{r.score.toFixed(2)}</span>
                      </div>
                      <ScoreBar value={r.score} max={max} />
                      <button
                        type="button"
                        onClick={() => p.onPick(r.heroId, r.position)}
                        className="mt-1.5 rounded bg-radiant-dim px-2 py-0.5 text-[11px] font-medium text-radiant ring-1 ring-radiant/40 hover:bg-radiant/25"
                      >
                        Elegir
                      </button>
                      {r.lowSample && <span className="ml-2 text-[10px] text-ink-400">muestra baja</span>}
                    </div>
                  </div>
                  {r.reasons.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-[12px] leading-snug text-ink-300">
                      {r.reasons.map((x) => (
                        <li key={x} className={x.startsWith("Ojo") ? "text-dire/90" : ""}>
                          · {x}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {p.analysis && (
        <section className={`space-y-2 transition-opacity ${p.analysisLoading ? "opacity-60" : ""}`}>
          <div className="flex items-baseline justify-between">
            <SectionTitle>Alertas del draft</SectionTitle>
            {p.analysisLoading && <span className="animate-pulse text-[11px] text-ink-400">actualizando…</span>}
          </div>
          {p.analysis.alerts.length ? (
            <ul className="space-y-1.5">
              {p.analysis.alerts.map((a) => (
                <li key={a} className="flex gap-2 rounded bg-ink-850 px-2.5 py-2 text-[13px] leading-snug ring-1 ring-ink-700">
                  <span className="text-gold">◆</span>
                  {a}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-400">Nada destacable por ahora.</p>
          )}
          <TeamSummary title="Tu equipo" t={p.analysis.allies} tone="radiant" />
          <TeamSummary title="Rival" t={p.analysis.enemies} tone="dire" />
        </section>
      )}

      <div className="mt-auto">{p.meta && <MetaFooter meta={p.meta} />}</div>
    </aside>
  );
}
