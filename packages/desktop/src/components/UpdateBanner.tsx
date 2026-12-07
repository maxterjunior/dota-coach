import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useEffect, useState } from "react";

type Status =
  | { kind: "idle" }
  | { kind: "available"; update: Update }
  | { kind: "downloading"; update: Update; percent: number | null }
  | { kind: "error"; message: string };

/**
 * Al abrir la app busca una versión nueva en GitHub Releases (latest.json). Si hay, muestra
 * un aviso; con «Actualizar» la descarga, la instala (firma verificada por el plugin) y
 * reinicia la app. Solo en la app de escritorio.
 */
export function UpdateBanner() {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    check().then(
      (update) => !cancelled && update && setStatus({ kind: "available", update }),
      (e) => console.warn("[dota-coach] no se pudo buscar actualizaciones:", e), // sin red: no molestamos
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (dismissed || status.kind === "idle") return null;

  const install = async (update: Update) => {
    let total = 0;
    let done = 0;
    setStatus({ kind: "downloading", update, percent: null });
    try {
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        if (ev.event === "Progress") {
          done += ev.data.chunkLength;
          setStatus({ kind: "downloading", update, percent: total ? Math.round((done / total) * 100) : null });
        }
      });
      await relaunch();
    } catch (e) {
      setStatus({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div role="status" className="flex items-center gap-3 border-b border-ink-700 bg-gold-dim/40 px-5 py-1.5 text-xs text-ink-100">
      {status.kind === "available" && (
        <>
          <span>
            Hay una versión nueva: <strong className="text-gold">{status.update.version}</strong>
          </span>
          <button
            type="button"
            onClick={() => install(status.update)}
            className="rounded bg-gold/20 px-2 py-0.5 font-medium text-gold ring-1 ring-gold/50 hover:bg-gold/30"
          >
            Actualizar y reiniciar
          </button>
          <button type="button" onClick={() => setDismissed(true)} className="ml-auto text-ink-400 hover:text-ink-100">
            Más tarde
          </button>
        </>
      )}
      {status.kind === "downloading" && (
        <span className="animate-pulse">
          Descargando la versión {status.update.version}
          {status.percent != null ? ` (${status.percent}%)` : ""}… la app se reiniciará sola.
        </span>
      )}
      {status.kind === "error" && (
        <>
          <span className="text-dire">No se pudo actualizar: {status.message}</span>
          <button type="button" onClick={() => setDismissed(true)} className="ml-auto text-ink-400 hover:text-ink-100">
            Cerrar
          </button>
        </>
      )}
    </div>
  );
}
