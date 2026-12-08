import { useCallback, useEffect, useRef, useState } from "react";
import { DraftScreen } from "./components/DraftScreen";
import { Header, type Screen } from "./components/Header";
import { SettingsDialog } from "./components/SettingsDialog";
import { createPlatform, saveConfig, type ConfigChanges, type Platform } from "./lib/platform";
import { UpdateBanner } from "./components/UpdateBanner";
import { PHASE, useGsi } from "./lib/gsi";
import { useHeroes, useOnline } from "./lib/useCoachData";
import { BuildScreen } from "./screens/BuildScreen";
import { LiveScreen } from "./screens/LiveScreen";
import { MatchesScreen } from "./screens/MatchesScreen";
import { PatchScreen } from "./screens/PatchScreen";

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 items-center justify-center p-10 text-center text-ink-300">{children}</div>;
}

/** Pantalla inicial guardada (o desde la URL: #s=build en modo navegador). */
function initialScreen(): Screen {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get("s");
  const saved = fromHash ?? localStorage.getItem("dota-coach:screen");
  return saved === "build" || saved === "patch" || saved === "matches" || saved === "live" ? saved : "draft";
}

/** En modo navegador no hay config.json: el account ID se puede pasar en la URL (#acc=123). */
function browserAccount(platform: Platform): number | null {
  if (platform.mode !== "browser") return null;
  const acc = Number(new URLSearchParams(location.hash.slice(1)).get("acc"));
  return Number.isInteger(acc) && acc > 0 ? acc : null;
}

function Loaded({ platform, onSaveConfig }: { platform: Platform; onSaveConfig: (c: ConfigChanges) => Promise<void> }) {
  const { heroes, meta, error, retry } = useHeroes(platform.coach);
  const online = useOnline();
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [settingsOpen, setSettingsOpen] = useState(() => new URLSearchParams(location.hash.slice(1)).has("ajustes"));
  useEffect(() => localStorage.setItem("dota-coach:screen", screen), [screen]);

  // Estado de tu partida por Game State Integration. Una vez por partida: al empezar (tras
  // el draft) se abre el panel En vivo, y al terminar, la revisión en Mis partidas.
  const gsi = useGsi();
  const [reviewMatchId, setReviewMatchId] = useState<number | null>(null);
  const autoSwitched = useRef(new Set<string>());
  const openReview = useCallback((matchId: number) => {
    setReviewMatchId(matchId);
    setScreen("matches");
  }, []);
  useEffect(() => {
    const s = gsi.state;
    if (!s?.matchId) return;
    const once = (tag: string, fn: () => void) => {
      const key = `${s.matchId}:${tag}`;
      if (autoSwitched.current.has(key)) return;
      autoSwitched.current.add(key);
      fn();
    };
    if (s.gameState === PHASE.preGame || s.gameState === PHASE.inProgress) once("start", () => setScreen("live"));
    if (s.gameState === PHASE.postGame) once("end", () => openReview(Number(s.matchId)));
  }, [gsi.state, openReview]);

  // Precarga en segundo plano los datos de los héroes de tus últimas 5 partidas, para que
  // el draft no tenga que descargarlos. Empieza cuando ya cargó la lista de héroes.
  const ready = heroes != null;
  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    const t0 = performance.now();
    platform.coach.prefetchRecentHeroes({ signal: ctrl.signal }).then(
      (r) => r.heroes && console.info(`[dota-coach] precarga: ${r.heroes} héroes (${r.failed} con error) en ${Math.round(performance.now() - t0)} ms`),
      (e) => console.warn("[dota-coach] precarga fallida:", e),
    );
    return () => ctrl.abort();
  }, [platform, ready]);

  return (
    <div className="flex h-full flex-col">
      <Header patch={meta?.patch ?? null} mode={platform.mode} screen={screen} onScreen={setScreen} onSettings={() => setSettingsOpen(true)} />
      {platform.mode === "tauri" && <UpdateBanner />}
      {!online && (
        <div role="status" className="border-b border-ink-700 bg-dire-dim/40 px-5 py-1.5 text-xs text-ink-200">
          Sin conexión a internet: se usan los datos guardados; lo que no esté en caché no se podrá calcular.
        </div>
      )}
      {error ? (
        <Centered>
          <div className="max-w-md space-y-2">
            <p className="text-dire">No pude cargar los datos de los héroes.</p>
            <p className="text-sm">{error}</p>
            <button
              type="button"
              onClick={retry}
              className="rounded-md px-3 py-1.5 text-xs text-ink-200 ring-1 ring-ink-500 hover:text-white hover:ring-ink-300"
            >
              Reintentar
            </button>
          </div>
        </Centered>
      ) : !heroes ? (
        <Centered>
          <span className="animate-pulse">Cargando héroes y comprobando el parche…</span>
        </Centered>
      ) : (
        <>
          {screen === "draft" && <DraftScreen coach={platform.coach} heroes={heroes} pool={platform.config?.pool ?? []} />}
          {screen === "live" && (
            <LiveScreen
              coach={platform.coach}
              heroes={heroes}
              gsi={gsi.state}
              updatedAt={gsi.at}
              desktop={platform.mode === "tauri"}
              anthropicApiKey={platform.config?.anthropicApiKey ?? null}
              onReview={openReview}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}
          {screen === "build" && <BuildScreen coach={platform.coach} heroes={heroes} />}
          {screen === "patch" && <PatchScreen coach={platform.coach} />}
          {screen === "matches" && (
            <MatchesScreen
              coach={platform.coach}
              heroes={heroes}
              accountId={platform.config?.accountId ?? browserAccount(platform)}
              focusMatchId={reviewMatchId}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}
          <SettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            config={platform.config}
            heroes={heroes}
            onSave={onSaveConfig}
          />
        </>
      )}
    </div>
  );
}

export function App() {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    createPlatform().then(setPlatform, (e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  // Al guardar ajustes se vuelve a crear la plataforma para que el coach use la config nueva.
  const onSaveConfig = useCallback(async (changes: ConfigChanges) => {
    await saveConfig(changes);
    setPlatform(await createPlatform());
  }, []);

  if (error) return <Centered>No se pudo iniciar: {error}</Centered>;
  if (!platform) return <Centered>Iniciando…</Centered>;
  return <Loaded platform={platform} onSaveConfig={onSaveConfig} />;
}
