import type { DotaCoach, HeroInfo } from "@dota-coach/core";
import { useCallback, useMemo } from "react";
import { useInsights } from "../lib/useCoachData";
import { useDraft } from "../lib/useDraft";
import { DraftBoard } from "./DraftBoard";
import { HeroGrid } from "./HeroGrid";
import { HeroSearch } from "./HeroSearch";
import { InsightsPanel } from "./InsightsPanel";
import { PositionPicker } from "./PositionPicker";

/** Pantalla Draft: slots, buscador, posición, grilla y panel de recomendaciones. */
export function DraftScreen({ coach, heroes, pool }: { coach: DotaCoach; heroes: HeroInfo[]; pool: string[] }) {
  const draft = useDraft();
  const { state } = draft;
  const heroById = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const allies = state.allies.filter((x): x is number => x != null);
  const enemies = state.enemies.filter((x): x is number => x != null);
  const insights = useInsights(coach, heroes, allies, enemies, state.position, pool);

  const recommended = useMemo(() => new Set(insights.recommendations.map((r) => r.heroId)), [insights.recommendations]);
  const allySet = useMemo(() => new Set(allies), [allies.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = useCallback((h: HeroInfo) => draft.pick(h.id), [draft.pick]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickEnemy = useCallback((h: HeroInfo) => draft.pick(h.id, "enemies"), [draft.pick]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-0 flex-1">
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-4 border-b border-ink-700 bg-ink-900/60 px-5 pt-4 pb-4">
          <DraftBoard state={state} heroById={heroById} onActivate={draft.activate} onClear={draft.clearSlot} />
          <div className="flex flex-wrap items-center gap-4">
            <HeroSearch heroes={heroes} taken={draft.taken} onPick={pick} />
            <PositionPicker value={state.position} onChange={draft.setPosition} />
            <div className="ml-auto flex items-center gap-3">
              <span className="text-[11px] text-ink-400">Clic: slot activo · Clic derecho: rival</span>
              <button
                type="button"
                onClick={draft.reset}
                className="rounded-md px-3 py-1.5 text-xs text-ink-300 ring-1 ring-ink-600 hover:text-ink-100 hover:ring-ink-400"
              >
                Limpiar draft
              </button>
            </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <HeroGrid heroes={heroes} taken={draft.taken} allies={allySet} recommended={recommended} onPick={pick} onPickEnemy={pickEnemy} />
        </div>
      </main>
      <InsightsPanel
        {...insights}
        heroById={heroById}
        canPick={allies.length < 5}
        position={state.position}
        onPick={(id) => draft.pick(id, "allies")}
      />
    </div>
  );
}
