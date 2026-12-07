const TABS = [
  { id: "draft", label: "Draft", ready: true },
  { id: "build", label: "Build", ready: false },
  { id: "patch", label: "Parche", ready: false },
  { id: "matches", label: "Mis partidas", ready: false },
];

export function Header({ patch, mode }: { patch: string | null; mode: "tauri" | "browser" }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-6 border-b border-ink-700 bg-ink-950/60 px-5">
      <div className="flex items-center gap-2.5">
        <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
          <circle cx="16" cy="16" r="14" fill="none" stroke="var(--color-gold)" strokeWidth="2" />
          <path d="M16 6 26 16 16 26 6 16Z" fill="var(--color-dire)" />
          <path d="M16 6 6 16l5 5L21 11Z" fill="var(--color-radiant)" />
        </svg>
        <span className="font-display text-lg tracking-[0.15em] text-ink-100">DOTA COACH</span>
      </div>
      <nav className="flex h-full items-stretch gap-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={!t.ready}
            title={t.ready ? undefined : "Llega en la fase 4"}
            className={`relative px-3 text-sm tracking-wide transition ${
              t.id === "draft" ? "text-ink-100" : "cursor-not-allowed text-ink-500"
            }`}
          >
            {t.label}
            {t.id === "draft" && <span className="absolute inset-x-2 bottom-0 h-0.5 bg-gold" />}
          </button>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2 text-xs">
        {mode === "browser" && (
          <span className="rounded bg-dire-dim px-2 py-1 text-dire" title="Sin Tauri: caché en memoria y sin config.json">
            modo navegador
          </span>
        )}
        {patch && <span className="rounded bg-ink-800 px-2 py-1 text-ink-200 ring-1 ring-ink-600">Parche {patch}</span>}
      </div>
    </header>
  );
}
