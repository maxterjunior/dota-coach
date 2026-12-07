import { useEffect, useState } from "react";
import { DraftScreen } from "./components/DraftScreen";
import { Header } from "./components/Header";
import { createPlatform, type Platform } from "./lib/platform";
import { useHeroes } from "./lib/useCoachData";

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 items-center justify-center p-10 text-center text-ink-300">{children}</div>;
}

function Loaded({ platform }: { platform: Platform }) {
  const { heroes, meta, error } = useHeroes(platform.coach);
  return (
    <div className="flex h-full flex-col">
      <Header patch={meta?.patch ?? null} mode={platform.mode} />
      {error ? (
        <Centered>
          <div className="max-w-md space-y-2">
            <p className="text-dire">No pude cargar los datos de los héroes.</p>
            <p className="text-sm">{error}</p>
          </div>
        </Centered>
      ) : !heroes ? (
        <Centered>
          <span className="animate-pulse">Cargando héroes y comprobando el parche…</span>
        </Centered>
      ) : (
        <DraftScreen coach={platform.coach} heroes={heroes} pool={platform.config?.pool ?? []} />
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
  if (error) return <Centered>No se pudo iniciar: {error}</Centered>;
  if (!platform) return <Centered>Iniciando…</Centered>;
  return <Loaded platform={platform} />;
}
