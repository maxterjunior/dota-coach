import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Ejecuta una consulta asíncrona cuando cambian sus dependencias y guarda el
 * resultado, el estado de carga y el error. Descarta respuestas viejas.
 */
export function useAsync<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const req = useRef(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!fn) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    const id = ++req.current;
    setLoading(true);
    fn().then(
      (d) => {
        if (id !== req.current) return;
        setData(d);
        setError(null);
        setLoading(false);
      },
      (e) => {
        if (id !== req.current) return;
        setError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}
