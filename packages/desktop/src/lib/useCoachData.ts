import {
  picksLeftInRound,
  roundFromAllies,
  type DotaCoach,
  type DraftAnalysis,
  type HeroInfo,
  type Recommendation,
  type ResultMeta,
  type RoundResult,
} from "@dota-coach/core";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DraftMode } from "./useDraft";

/** Carga la lista de héroes una vez. */
export function useHeroes(coach: DotaCoach) {
  const [heroes, setHeroes] = useState<HeroInfo[] | null>(null);
  const [meta, setMeta] = useState<ResultMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setError(null);
    coach.listHeroes().then(
      (r) => {
        setHeroes(r.data);
        setMeta(r.meta);
      },
      (e) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, [coach, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { heroes, meta, error, retry };
}

/** Si el sistema dice que no hay red. Se actualiza al conectarse o desconectarse. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

export interface Insights {
  recommendations: Recommendation[];
  round: RoundResult | null;
  analysis: DraftAnalysis | null;
  meta: ResultMeta | null;
  /** Milisegundos que tardaron las recomendaciones (incluye descargas si faltaban datos). */
  elapsedMs: number | null;
}

/** Ronda actual y cuántos picks le tocan a tu equipo (modo rondas 2-2-1). */
export function roundInfo(alliesPicked: number) {
  return { round: roundFromAllies(alliesPicked), picks: picksLeftInRound(alliesPicked) };
}

/**
 * Recomendaciones + análisis del draft. Espera 350 ms después del último cambio
 * (para no pedir datos en cada clic) y descarta respuestas viejas si el draft cambió
 * mientras tanto. Las recomendaciones se muestran apenas están listas; el análisis
 * del draft (que puede necesitar descargar más datos) llega después, sin frenarlas.
 */
export function useInsights(
  coach: DotaCoach,
  heroes: HeroInfo[] | null,
  opts: {
    allies: number[];
    enemies: number[];
    position: number | null;
    /** Posiciones de tu equipo sin héroe (modo libre, si no indicas tu posición). */
    openPositions: number[];
    pool: string[];
    mode: DraftMode;
    roundPositions: number[];
  },
) {
  const [data, setData] = useState<Insights>({ recommendations: [], round: null, analysis: null, meta: null, elapsedMs: null });
  const [loading, setLoading] = useState(false);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);
  const { allies, enemies, position, openPositions, pool, mode, roundPositions } = opts;
  const key = [allies, enemies, position, openPositions, pool, mode, roundPositions].map(String).join("|");

  useEffect(() => {
    if (!heroes) return;
    const id = ++reqId.current;
    const current = () => id === reqId.current;
    const keyOf = (heroId: number) => heroes.find((h) => h.id === heroId)?.key ?? String(heroId);
    const a = allies.map(keyOf);
    const e = enemies.map(keyOf);
    setLoading(true);
    setAnalysisLoading(true);
    const timer = setTimeout(async () => {
      // 1) Recomendaciones: se publican en cuanto están.
      const t0 = performance.now();
      let recMeta: ResultMeta | null = null;
      try {
        let rec = null;
        let round = null;
        if (a.length < 5 && mode === "libre") {
          rec = await coach.recommendPick({ allies: a, enemies: e, position: position ?? undefined, openPositions, myPool: pool, limit: 6 });
        }
        if (a.length < 5 && mode === "rondas" && roundPositions.length === roundInfo(a.length).picks) {
          round = await coach.recommendRound({ allies: a, enemies: e, positions: roundPositions, myPool: pool, limit: 5 });
        }
        if (!current()) return;
        recMeta = rec?.meta ?? round?.meta ?? null;
        const elapsedMs = rec || round ? performance.now() - t0 : null;
        setData((d) => ({ ...d, recommendations: rec?.data.recommendations ?? [], round: round?.data ?? null, meta: recMeta, elapsedMs }));
        setError(null);
      } catch (err) {
        if (current()) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (current()) setLoading(false);
      }
      if (!current()) return;

      // 2) Análisis del draft, después (comparte la cola de peticiones: así no le quita turno a lo anterior).
      try {
        const ana = a.length || e.length ? await coach.analyzeDraft({ allies: a, enemies: e }) : null;
        if (!current()) return;
        const metas = [recMeta, ana?.meta].filter((m): m is ResultMeta => !!m);
        const warnings = [...new Set(metas.flatMap((m) => m.warnings))];
        const meta = metas[0] ?? null;
        setData((d) => ({
          ...d,
          analysis: ana?.data ?? null,
          meta: meta ? { ...meta, warnings, stale: metas.some((m) => m.stale) } : null,
        }));
      } catch (err) {
        if (current()) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (current()) setAnalysisLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coach, heroes, key]);

  return { ...data, loading, analysisLoading, error };
}
