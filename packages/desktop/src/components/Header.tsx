export type Screen = "draft" | "live" | "build" | "patch" | "matches";

const TABS: { id: Screen; label: string }[] = [
  { id: "draft", label: "Draft" },
  { id: "live", label: "En vivo" },
  { id: "build", label: "Build" },
  { id: "patch", label: "Parche" },
  { id: "matches", label: "Mis partidas" },
];

interface Props {
  patch: string | null;
  mode: "tauri" | "browser";
  screen: Screen;
  onScreen: (s: Screen) => void;
  onSettings: () => void;
}

export function Header({ patch, mode, screen, onScreen, onSettings }: Props) {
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
      <nav className="flex h-full items-stretch gap-1" aria-label="Pantallas">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={screen === t.id ? "page" : undefined}
            onClick={() => onScreen(t.id)}
            className={`relative px-3 text-sm tracking-wide transition outline-none focus-visible:text-gold ${
              screen === t.id ? "text-ink-100" : "text-ink-400 hover:text-ink-200"
            }`}
          >
            {t.label}
            {screen === t.id && <span className="absolute inset-x-2 bottom-0 h-0.5 bg-gold" />}
          </button>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2 text-xs">
        {mode === "browser" && (
          <span className="rounded bg-dire-dim px-2 py-1 text-dire" title="Sin Tauri: caché en memoria y sin ajustes">
            modo navegador
          </span>
        )}
        {patch && <span className="rounded bg-ink-800 px-2 py-1 text-ink-200 ring-1 ring-ink-600">Parche {patch}</span>}
        <button
          type="button"
          onClick={onSettings}
          aria-label="Ajustes"
          title="Ajustes"
          className="flex size-8 items-center justify-center rounded-md text-ink-300 ring-1 ring-ink-600 hover:text-gold hover:ring-gold/60"
        >
          <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="10" cy="10" r="2.6" />
            <path d="M10 1.8v2.4M10 15.8v2.4M1.8 10h2.4M15.8 10h2.4M4.2 4.2l1.7 1.7M14.1 14.1l1.7 1.7M4.2 15.8l1.7-1.7M14.1 5.9l1.7-1.7" />
          </svg>
        </button>
      </div>
    </header>
  );
}
