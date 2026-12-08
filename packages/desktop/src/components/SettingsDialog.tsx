import { Dialog } from "@base-ui/react/dialog";
import { parseAccountId, type HeroInfo } from "@dota-coach/core";
import { useEffect, useState } from "react";
import type { AppConfig, ConfigChanges } from "../lib/platform";
import { HeroSearch } from "./HeroSearch";
import { Button } from "./ui";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: AppConfig | null;
  heroes: HeroInfo[];
  onSave: (changes: ConfigChanges) => Promise<void>;
}

/**
 * Ajustes: Steam account ID, pool de héroes, API key de OpenDota y token de STRATZ. Se guardan en el
 * config.json compartido con el servidor MCP (que los lee al arrancar).
 */
export function SettingsDialog({ open, onOpenChange, config, heroes, onSave }: Props) {
  const [account, setAccount] = useState("");
  const [pool, setPool] = useState<string[]>([]);
  const [apiKey, setApiKey] = useState("");
  const [stratzToken, setStratzToken] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAccount(config?.accountId ? String(config.accountId) : "");
    setPool(config?.pool ?? []);
    setApiKey("");
    setStratzToken("");
    setAnthropicKey("");
    setError(null);
  }, [open, config]);

  const parsed = account.trim() ? parseAccountId(account) : null;
  const byName = new Map(heroes.map((h) => [h.name, h]));
  const poolHeroes = pool.map((n) => byName.get(n) ?? heroes.find((h) => h.key === n)).filter((h): h is HeroInfo => !!h);

  const save = async () => {
    if (account.trim() && parsed == null) {
      setError("No reconozco ese account ID. Usa el número de tu perfil de OpenDota, tu SteamID64 o el enlace del perfil.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const changes: ConfigChanges = { accountId: parsed, pool: poolHeroes.map((h) => h.name) };
      if (apiKey.trim()) changes.openDotaApiKey = apiKey.trim();
      if (stratzToken.trim()) changes.stratzApiToken = stratzToken.trim();
      if (anthropicKey.trim()) changes.anthropicApiKey = anthropicKey.trim();
      await onSave(changes);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/60 transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 w-[520px] max-w-[calc(100vw-3rem)] -translate-x-1/2 -translate-y-1/2 space-y-5 rounded-lg bg-ink-850 p-5 shadow-2xl ring-1 ring-ink-600 transition-[opacity,scale] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div>
            <Dialog.Title className="font-display text-lg tracking-wide text-gold">Ajustes</Dialog.Title>
            <Dialog.Description className="text-xs text-ink-400">
              {config ? (
                <>Se guardan en <code className="text-ink-300">{config.configPath}</code>, compartido con el servidor MCP.</>
              ) : (
                "En modo navegador no se pueden guardar ajustes: abre la app de escritorio."
              )}
            </Dialog.Description>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold tracking-wider text-ink-200 uppercase">Steam account ID</span>
            <input
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              placeholder="p. ej. 123456789 o https://www.opendota.com/players/123456789"
              className="h-9 w-full rounded-md bg-ink-900 px-3 text-sm ring-1 ring-ink-600 outline-none focus:ring-gold"
            />
            <span className="block text-[11px] text-ink-400">
              {account.trim()
                ? parsed != null
                  ? `Se guardará como ${parsed}.`
                  : "No lo reconozco todavía."
                : "Es el número de tu perfil en opendota.com/players/<número>. Tu perfil de Dota debe tener activado «Exponer datos públicos de partidas»."}
            </span>
          </label>

          <div className="space-y-1">
            <span className="text-xs font-semibold tracking-wider text-ink-200 uppercase">Tu pool de héroes</span>
            <HeroSearch
              heroes={heroes}
              taken={new Set(poolHeroes.map((h) => h.id))}
              onPick={(h) => setPool((p) => [...p, h.name])}
              placeholder="Agregar héroe a tu pool…"
              widthClass="w-full"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {poolHeroes.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setPool((p) => p.filter((n) => n !== h.name && n !== h.key))}
                  title="Quitar"
                  className="flex items-center gap-1 rounded bg-ink-700 py-0.5 pr-2 pl-0.5 text-[12px] hover:bg-dire-dim"
                >
                  <img src={h.icon} alt="" className="size-5" />
                  {h.name} ×
                </button>
              ))}
              {poolHeroes.length === 0 && <span className="text-[11px] text-ink-500">Vacío. Los héroes del pool reciben un bonus en las recomendaciones.</span>}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold tracking-wider text-ink-200 uppercase">API key de OpenDota</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={config?.openDotaApiKey ? "Configurada (escribe para reemplazarla)" : "Opcional"}
              autoComplete="off"
              className="h-9 w-full rounded-md bg-ink-900 px-3 text-sm ring-1 ring-ink-600 outline-none focus:ring-gold"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold tracking-wider text-ink-200 uppercase">Token de STRATZ</span>
            <input
              type="password"
              value={stratzToken}
              onChange={(e) => setStratzToken(e.target.value)}
              placeholder={config?.stratzApiToken ? "Configurado (escribe para reemplazarlo)" : "Opcional"}
              autoComplete="off"
              className="h-9 w-full rounded-md bg-ink-900 px-3 text-sm ring-1 ring-ink-600 outline-none focus:ring-gold"
            />
            <span className="block text-[11px] text-ink-500">
              Gratis en stratz.com/api. Sirve para saber en qué posición (1-5) se juega cada héroe; sin él se estima con sus roles.
            </span>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold tracking-wider text-ink-200 uppercase">API key de Anthropic</span>
            <input
              type="password"
              value={anthropicKey}
              onChange={(e) => setAnthropicKey(e.target.value)}
              placeholder={config?.anthropicApiKey ? "Configurada (escribe para reemplazarla)" : "Opcional"}
              autoComplete="off"
              className="h-9 w-full rounded-md bg-ink-900 px-3 text-sm ring-1 ring-ink-600 outline-none focus:ring-gold"
            />
            <span className="block text-[11px] text-ink-500">
              Para los consejos de Claude en el panel En vivo (console.anthropic.com). Cada consejo cuesta unos centavos de dólar.
            </span>
          </label>

          {error && <p className="rounded bg-dire-dim/60 px-3 py-2 text-xs text-dire">{error}</p>}
          <p className="text-[11px] text-ink-500">Si usas el servidor MCP en Claude Code, reconéctalo (/mcp) para que lea los cambios.</p>

          <div className="flex justify-end gap-2">
            <Dialog.Close className="rounded-md px-3 py-1.5 text-xs text-ink-300 ring-1 ring-ink-600 hover:text-ink-100">Cancelar</Dialog.Close>
            <Button tone="gold" onClick={save} disabled={!config || saving}>
              {saving ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
