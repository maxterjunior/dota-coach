import type { DotaCoach, HeroInfo } from "@dota-coach/core";
import { useCallback, useMemo } from "react";
import { useAsync } from "../lib/useAsync";
import { roundInfo, useInsights } from "../lib/useCoachData";
import { openPositions, useDraft } from "../lib/useDraft";
import { DraftBoard } from "./DraftBoard";
import { HeroGrid } from "./HeroGrid";
import { HeroSearch } from "./HeroSearch";
import { InsightsPanel } from "./InsightsPanel";
import { PositionPicker } from "./PositionPicker";
import { ModeSwitch, RoundTracker } from "./RoundTracker";

/** Pantalla Draft: slots, buscador, modo, posiciones, grilla y panel de recomendaciones. */
export function DraftScreen({ coach, heroes, pool }: { coach: DotaCoach; heroes: HeroInfo[]; pool: string[] }) {
  // Encaje de cada héroe por posición: un aliado elegido sin marcar slot va a su posición más probable.
  const fits = useAsync(() => coach.heroPositionFits().then((r) => r.data), [coach]);
  const draft = useDraft(fits.data);
  const { state } = draft;
  const heroById = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const allies = state.allies.filter((x): x is number => x != null);
  const enemies = state.enemies.filter((x): x is number => x != null);
  const { round, picks: picksNeeded } = roundInfo(allies.length);
  const open = openPositions(state.allies);
  const usedPositions = useMemo(
    () => new Set([1, 2, 3, 4, 5].filter((p) => !open.includes(p))),
    [open.join(",")], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Tu posición solo cuenta si su slot sigue libre; si no, se recomienda para las libres.
  const myPosition = state.position && !usedPositions.has(state.position) ? state.position : null;
  const roundPositions = state.roundPositions
    .filter((p) => !usedPositions.has(p))
    .slice(0, picksNeeded)
    .sort((a, b) => a - b);

  const insights = useInsights(coach, heroes, {
    allies,
    enemies,
    position: myPosition,
    openPositions: open,
    pool,
    mode: state.mode,
    roundPositions,
  });

  const recommended = useMemo(() => {
    if (state.mode === "rondas") return new Set(insights.round?.suggestions.flatMap((s) => s.picks.map((p) => p.rec.heroId)) ?? []);
    return new Set(insights.recommendations.map((r) => r.heroId));
  }, [state.mode, insights.round, insights.recommendations]);
  const allySet = useMemo(() => new Set(allies), [allies.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = useCallback((h: HeroInfo) => draft.pick(h.id), [draft.pick]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickEnemy = useCallback((h: HeroInfo) => draft.pick(h.id, "enemies"), [draft.pick]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-0 flex-1">
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-3 border-b border-ink-700 bg-ink-900/60 px-5 pt-4 pb-4">
          <DraftBoard
            state={state}
            heroById={heroById}
            onActivate={draft.activate}
            onClear={draft.clearSlot}
            onMoveAlly={draft.moveAlly}
          />
          <div className="flex flex-wrap items-center gap-4">
            <ModeSwitch mode={state.mode} onChange={draft.setMode} />
            <HeroSearch heroes={heroes} taken={draft.taken} onPick={pick} />
            {state.mode === "libre" ? (
              <PositionPicker
                label="Tu posición"
                value={myPosition ? [myPosition] : []}
                onChange={(v) => draft.setPosition(v[0] ?? null)}
                disabled={usedPositions}
              />
            ) : (
              <PositionPicker
                label="Posiciones de la ronda"
                value={roundPositions}
                onChange={draft.setRoundPositions}
                max={Math.max(1, picksNeeded)}
                disabled={usedPositions}
              />
            )}
            <div className="ml-auto flex items-center gap-3">
              <span className="text-[11px] text-ink-400">Aliado: va a su posición más probable (o al slot que marques) · Clic derecho: rival</span>
              <button
                type="button"
                onClick={draft.reset}
                className="rounded-md px-3 py-1.5 text-xs text-ink-300 ring-1 ring-ink-600 hover:text-ink-100 hover:ring-ink-400"
              >
                Limpiar draft
              </button>
            </div>
          </div>
          {state.mode === "rondas" && (
            <RoundTracker allies={allies.length} enemies={enemies.length} round={round} picksNeeded={picksNeeded} />
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <HeroGrid heroes={heroes} taken={draft.taken} allies={allySet} recommended={recommended} onPick={pick} onPickEnemy={pickEnemy} />
        </div>
      </main>
      <InsightsPanel
        {...insights}
        heroById={heroById}
        canPick={allies.length < 5}
        position={myPosition}
        openPositions={open}
        onPick={(id, position) => draft.pick(id, "allies", position)}
        mode={state.mode}
        roundNumber={round}
        picksNeeded={picksNeeded}
        roundPositions={roundPositions}
        onPickPair={draft.pickMany}
      />
    </div>
  );
}
