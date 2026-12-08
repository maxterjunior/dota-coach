import { nextItems, upcomingTimers, type DotaCoach, type HeroInfo, type NextItem } from "@dota-coach/core";
import { useMemo } from "react";
import { Button, Card, ErrorBox, fmtTime, ItemIcon, MetaFooter, SectionTitle, Spinner } from "../components/ui";
import { PHASE, phaseLabel, useGsiSetup, type GsiState } from "../lib/gsi";
import { useAsync } from "../lib/useAsync";

/**
 * Pantalla En vivo: con los datos de TU héroe que manda Dota por Game State Integration
 * (oro, ítems, reloj) muestra qué comprar ahora contra el draft rival que marcaste en la
 * pantalla Draft, y los eventos con horario fijo que vienen (runas, stackeo, noche).
 * Se muestra en la ventana de la app (segunda pantalla), no encima del juego.
 */

/** Rivales y tu posición guardados en la pantalla Draft (mismo localStorage). */
function draftContext(): { enemies: number[]; position: number | null } {
  try {
    const d = JSON.parse(localStorage.getItem("dota-coach:draft") ?? "{}") as { enemies?: (number | null)[]; position?: number | null };
    return { enemies: (d.enemies ?? []).filter((x): x is number => x != null), position: d.position ?? null };
  } catch {
    return { enemies: [], position: null };
  }
}

function Setup() {
  const { status, error, setEnabled } = useGsiSetup();
  if (!status && !error) return <Spinner label="Revisando la instalación de Dota…" />;
  return (
    <Card className="max-w-xl space-y-3">
      <SectionTitle>Conectar con Dota 2</SectionTitle>
      {status && !status.dotaFound && <ErrorBox message="No encontré Dota 2 en las bibliotecas de Steam." />}
      {status?.dotaFound && !status.installed && (
        <>
          <p className="text-sm text-ink-200">
            La app lee el estado de tu partida con Game State Integration, la función oficial de Valve: tu oro, tus ítems y el reloj. No lee
            nada del rival ni dibuja sobre el juego.
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-300">
            <li>Activa la conexión (copia un archivo de configuración a la carpeta de Dota).</li>
            <li>
              En Steam: clic derecho en Dota 2 → Propiedades → Opciones de lanzamiento, agrega <code className="text-gold">-gamestateintegration</code>.
            </li>
            <li>Reinicia Dota si estaba abierto.</li>
          </ol>
          <Button tone="gold" onClick={() => setEnabled(true)}>
            Activar conexión
          </Button>
        </>
      )}
      {status?.installed && (
        <div className="flex items-center gap-3 text-sm text-ink-300">
          <span>Conexión activada. Esperando datos de Dota…</span>
          <Button className="ml-auto" onClick={() => setEnabled(false)}>
            Desactivar
          </Button>
        </div>
      )}
      {status && !status.listening && (
        <ErrorBox message="La app no pudo escuchar en el puerto 47001: ¿está corriendo el receptor de prueba (tools/gsi-probe)? Ciérralo y reinicia la app." />
      )}
      {error && <ErrorBox message={error} />}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md bg-ink-800 px-3 py-2 ring-1 ring-ink-700">
      <div className="text-[10px] tracking-wider text-ink-400 uppercase">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  );
}

function ItemList({ title, items, empty, highlight }: { title: string; items: NextItem[]; empty: string; highlight?: boolean }) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold tracking-wider text-ink-300 uppercase">{title}</div>
      {items.length === 0 && <p className="text-sm text-ink-400">{empty}</p>}
      <ul className="space-y-1.5">
        {items.map((it, i) => (
          <li key={it.key} className={`flex items-center gap-3 rounded-md px-2 py-1.5 ${highlight && i === 0 ? "bg-ink-800 ring-1 ring-gold/40" : ""}`}>
            <ItemIcon name={it.name} img={it.img} cost={it.cost} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{it.name}</div>
              <div className="truncate text-[11px] text-ink-400">{it.why}</div>
            </div>
            <div className="text-right text-xs">
              {it.affordable ? (
                <span className="font-semibold text-radiant">Te alcanza</span>
              ) : (
                <span className="text-ink-300">faltan {it.remaining.toLocaleString("es-ES")}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NextItems({ coach, hero, gsi, enemies, position }: { coach: DotaCoach; hero: HeroInfo; gsi: GsiState; enemies: HeroInfo[]; position: number | null }) {
  const enemyNames = enemies.map((e) => e.name);
  const plan = useAsync(
    () => coach.liveItemPlan({ hero: hero.name, enemies: enemyNames, position: position ?? undefined }),
    [coach, hero.name, enemyNames.join(","), position],
  );
  const gold = gsi.gold ?? 0;
  const core = plan.data ? nextItems(plan.data.data, gsi.items, gold, "build") : [];
  const counter = plan.data ? nextItems(plan.data.data, gsi.items, gold, "situational") : [];
  return (
    <Card className="space-y-3">
      <SectionTitle>Qué comprar ahora</SectionTitle>
      {enemies.length === 0 && (
        <p className="text-[11px] text-ink-400">Marca los rivales en la pantalla Draft para tener en cuenta los ítems situacionales.</p>
      )}
      {plan.error && <ErrorBox message={plan.error} />}
      {!plan.data && !plan.error && <Spinner label="Armando la build…" />}
      {plan.data && (
        <>
          <ItemList title="Siguiente de la build" items={core} empty="Ya tienes los ítems de la build." highlight />
          {enemies.length > 0 && <ItemList title="Contra su draft" items={counter} empty="Nada en especial contra este draft." />}
        </>
      )}
      {plan.data && <MetaFooter meta={plan.data.meta} />}
    </Card>
  );
}

function Timers({ clock }: { clock: number }) {
  const events = upcomingTimers(clock);
  return (
    <Card className="space-y-2">
      <SectionTitle>Lo que viene</SectionTitle>
      {events.length === 0 && <p className="text-sm text-ink-400">Nada en el próximo minuto.</p>}
      <ul className="space-y-1.5">
        {events.map((e) => (
          <li key={e.id} className={`flex items-baseline gap-3 text-sm ${e.inSec <= 15 ? "text-gold" : "text-ink-200"}`}>
            <span className="w-12 font-mono tabular-nums">{e.inSec <= 0 ? "ya" : `${e.inSec}s`}</span>
            <span className="font-medium">{e.label}</span>
            <span className="text-[11px] text-ink-400">
              {fmtTime(e.at)}
              {e.hint ? ` · ${e.hint}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function LiveScreen({
  coach,
  heroes,
  gsi,
  updatedAt,
  desktop,
  onReview,
}: {
  coach: DotaCoach;
  heroes: HeroInfo[];
  gsi: GsiState | null;
  updatedAt: number | null;
  desktop: boolean;
  onReview: (matchId: number) => void;
}) {
  const heroById = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  if (!desktop) return <div className="p-5 text-sm text-ink-400">El panel en vivo solo funciona en la app de escritorio.</div>;
  if (!gsi || !gsi.matchId) {
    return (
      <div className="flex flex-1 justify-center overflow-y-auto p-6">
        <Setup />
      </div>
    );
  }

  const hero = gsi.heroId ? heroById.get(gsi.heroId) : undefined;
  const { enemies, position } = draftContext();
  const enemyHeroes = enemies.map((id) => heroById.get(id)).filter((h): h is HeroInfo => !!h);
  const clock = gsi.clockTime ?? 0;
  const stale = updatedAt != null && Date.now() - updatedAt > 60_000;

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
      <div className="flex items-center gap-4">
        {hero && <img src={hero.img} alt="" className="h-12 w-[86px] rounded-md object-cover ring-1 ring-ink-600" />}
        <div>
          <h2 className="font-display text-xl">{hero?.name ?? "Eligiendo héroe…"}</h2>
          <div className="text-xs text-ink-400">
            {phaseLabel(gsi.gameState)}
            {gsi.team ? ` · ${gsi.team === "radiant" ? "Radiant" : "Dire"}` : ""}
            {gsi.paused ? " · en pausa" : ""}
            {stale ? " · sin datos nuevos del juego" : ""}
          </div>
        </div>
        <div className="ml-auto font-mono text-3xl tabular-nums text-ink-100">
          {clock < 0 ? "-" : ""}
          {fmtTime(Math.abs(clock))}
        </div>
      </div>

      {gsi.gameState === PHASE.postGame && (
        <Card className="flex items-center gap-3 ring-gold/40">
          <span className="text-sm">
            Partida terminada{gsi.winTeam && gsi.team ? (gsi.winTeam === gsi.team ? ": victoria." : ": derrota.") : "."}
          </span>
          <Button tone="gold" className="ml-auto" onClick={() => onReview(Number(gsi.matchId))}>
            Ver revisión
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-6 gap-2">
        <Stat label="Oro" value={<span className="text-gold">{gsi.gold ?? "—"}</span>} />
        <Stat label="Nivel" value={gsi.level ?? "—"} />
        <Stat label="KDA" value={`${gsi.kills ?? 0}/${gsi.deaths ?? 0}/${gsi.assists ?? 0}`} />
        <Stat label="Last hits" value={gsi.lastHits ?? "—"} />
        <Stat label="GPM" value={gsi.gpm ?? "—"} />
        <Stat label="XPM" value={gsi.xpm ?? "—"} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        {hero ? (
          <NextItems coach={coach} hero={hero} gsi={gsi} enemies={enemyHeroes} position={position} />
        ) : (
          <Card>
            <SectionTitle>Qué comprar ahora</SectionTitle>
            <p className="text-sm text-ink-400">Aparece cuando elijas tu héroe.</p>
          </Card>
        )}
        <Timers clock={clock} />
      </div>
    </div>
  );
}
