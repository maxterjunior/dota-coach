import {
  ROUND_PICKS,
  roundFromAllies,
  type DotaCoach,
  type DraftAnalysis,
  type HeroInfo,
  type Recommendation,
  type ResultMeta,
  type RoundResult,
} from "@dota-coach/core";
import { useEffect, useRef, useState } from "react";
import type { DraftMode } from "./useDraft";

/** Carga la lista de héroes una vez. */
export function useHeroes(coach: DotaCoach) {
  const [heroes, setHeroes] = useState<HeroInfo[] | null>(null);
  const [meta, setMeta] = useState<ResultMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    coach.listHeroes().then(
      (r) => {
        setHeroes(r.data);
        setMeta(r.meta);
      },
      (e) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, [coach]);
  return { heroes, meta, error };
}

export interface Insights {
  recommendations: Recommendation[];
  round: RoundResult | null;
  analysis: DraftAnalysis | null;
  meta: ResultMeta | null;
}

/** Ronda actual y cuántos picks le tocan a tu equipo (modo rondas 2-2-1). */
export function roundInfo(alliesPicked: number) {
  const round = roundFromAllies(alliesPicked);
  const picks = Math.min(ROUND_PICKS[round], 5 - alliesPicked);
  return { round, picks };
}

/**
 * Recomendaciones + análisis del draft. Espera 350 ms después del último cambio
 * (para no pedir datos en cada clic) y descarta respuestas viejas si el draft cambió
 * mientras tanto.
 */
export function useInsights(
  coach: DotaCoach,
  heroes: HeroInfo[] | null,
  opts: { allies: number[]; enemies: number[]; position: number | null; pool: string[]; mode: DraftMode; roundPositions: number[] },
) {
  const [data, setData] = useState<Insights>({ recommendations: [], round: null, analysis: null, meta: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);
  const { allies, enemies, position, pool, mode, roundPositions } = opts;
  const key = [allies, enemies, position, pool, mode, roundPositions].map(String).join("|");

  useEffect(() => {
    if (!heroes) return;
    const id = ++reqId.current;
    const keyOf = (heroId: number) => heroes.find((h) => h.id === heroId)?.key ?? String(heroId);
    const a = allies.map(keyOf);
    const e = enemies.map(keyOf);
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        let rec = null;
        let round = null;
        if (a.length < 5 && mode === "libre") {
          rec = await coach.recommendPick({ allies: a, enemies: e, position: position ?? undefined, myPool: pool, limit: 6 });
        }
        if (a.length < 5 && mode === "rondas" && roundPositions.length === roundInfo(a.length).picks) {
          round = await coach.recommendRound({ allies: a, enemies: e, positions: roundPositions, myPool: pool, limit: 5 });
        }
        const ana = a.length || e.length ? await coach.analyzeDraft({ allies: a, enemies: e }) : null;
        if (id !== reqId.current) return;
        const metas = [rec?.meta, round?.meta, ana?.meta].filter((m): m is ResultMeta => !!m);
        const warnings = [...new Set(metas.flatMap((m) => m.warnings))];
        const meta = metas[0] ?? null;
        setData({
          recommendations: rec?.data.recommendations ?? [],
          round: round?.data ?? null,
          analysis: ana?.data ?? null,
          meta: meta ? { ...meta, warnings, stale: metas.some((m) => m.stale) } : null,
        });
        setError(null);
      } catch (err) {
        if (id === reqId.current) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coach, heroes, key]);

  return { ...data, loading, error };
}
