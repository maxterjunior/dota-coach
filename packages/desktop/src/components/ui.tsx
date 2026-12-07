import type { ResultMeta } from "@dota-coach/core";

/** Piezas visuales compartidas por las pantallas. */

export const pct = (x: number | null | undefined, d = 1) => (x == null ? "—" : `${(x * 100).toFixed(d)}%`);
export const pp = (x: number) => `${x > 0 ? "+" : ""}${(x * 100).toFixed(1)} pp`;
export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function SectionTitle({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h2 className={`mb-2 font-display text-xs tracking-[0.25em] text-gold uppercase ${className}`}>{children}</h2>;
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-md bg-ink-850 p-3 ring-1 ring-ink-700 ${className}`}>{children}</div>;
}

export function Spinner({ label = "Cargando…" }: { label?: string }) {
  return <div className="animate-pulse py-6 text-center text-sm text-ink-400">{label}</div>;
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded bg-dire-dim/60 px-3 py-2 text-sm text-dire">{message}</div>;
}

export function Button({
  children,
  onClick,
  tone = "neutral",
  disabled,
  className = "",
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  tone?: "neutral" | "gold" | "radiant";
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  const tones = {
    neutral: "text-ink-200 ring-ink-600 hover:text-ink-100 hover:ring-ink-400",
    gold: "bg-gold-dim/60 text-gold ring-gold/50 hover:bg-gold-dim",
    radiant: "bg-radiant-dim text-radiant ring-radiant/40 hover:bg-radiant/25",
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-md px-3 py-1.5 text-xs font-medium ring-1 transition outline-none focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

/** Pie con el parche, la muestra, la fecha de los datos y los avisos. */
export function MetaFooter({ meta }: { meta: ResultMeta }) {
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

/** Ícono de ítem con nombre y costo en el tooltip. */
export function ItemIcon({ name, img, cost, size = "md" }: { name: string; img?: string; cost?: number | null; size?: "sm" | "md" }) {
  const cls = size === "sm" ? "h-6 w-[33px]" : "h-9 w-[50px]";
  return (
    <div className="flex flex-col items-center gap-0.5" title={`${name}${cost ? ` · ${cost} de oro` : ""}`}>
      {img ? (
        <img src={img} alt={name} loading="lazy" className={`${cls} rounded-sm object-cover ring-1 ring-ink-600`} />
      ) : (
        <div className={`${cls} rounded-sm bg-ink-700 ring-1 ring-ink-600`} />
      )}
    </div>
  );
}
