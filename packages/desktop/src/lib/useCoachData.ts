import type { DotaCoach, DraftAnalysis, HeroInfo, Recommendation, ResultMeta } from "@dota-coach/core";
import { useEffect, useRef, useState } from "react";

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
  analysis: DraftAnalysis | null;
  meta: ResultMeta | null;
}

/**
 * Recomendaciones + análisis del draft. Espera 350 ms después del último cambio
 * (para no pedir datos en cada clic) y descarta respuestas viejas si el draft cambió
 * mientras tanto.
 */
export function useInsights(
  coach: DotaCoach,
  heroes: HeroInfo[] | null,
  allies: number[],
  enemies: number[],
  position: number | null,
  pool: string[],
) {
  const [data, setData] = useState<Insights>({ recommendations: [], analysis: null, meta: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);
  const key = `${allies.join(",")}|${enemies.join(",")}|${position}|${pool.join(",")}`;

  useEffect(() => {
    if (!heroes) return;
    const id = ++reqId.current;
    const keyOf = (heroId: number) => heroes.find((h) => h.id === heroId)?.key ?? String(heroId);
    const a = allies.map(keyOf);
    const e = enemies.map(keyOf);
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const rec =
          a.length < 5
            ? await coach.recommendPick({ allies: a, enemies: e, position: position ?? undefined, myPool: pool, limit: 6 })
            : null;
        const ana = a.length || e.length ? await coach.analyzeDraft({ allies: a, enemies: e }) : null;
        if (id !== reqId.current) return;
        const warnings = [...new Set([...(rec?.meta.warnings ?? []), ...(ana?.meta.warnings ?? [])])];
        const meta = rec?.meta ?? ana?.meta ?? null;
        setData({
          recommendations: rec?.data.recommendations ?? [],
          analysis: ana?.data ?? null,
          meta: meta ? { ...meta, warnings, stale: !!(rec?.meta.stale || ana?.meta.stale) } : null,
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
