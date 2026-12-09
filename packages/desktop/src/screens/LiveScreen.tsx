import {
  nextItems,
  upcomingTimers,
  type DotaCoach,
  type HeroInfo,
  type LiveItemPlan,
  type NextItem,
  type TimerEvent,
  type WithMeta,
} from "@dota-coach/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { askChat, askCoach, HISTORY_LIMIT, type ChatMessage, type CoachInput, type CoachReply } from "../lib/aiCoach";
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
function draftContext(): { allies: number[]; enemies: number[]; position: number | null } {
  try {
    const d = JSON.parse(localStorage.getItem("dota-coach:draft") ?? "{}") as {
      allies?: (number | null)[];
      enemies?: (number | null)[];
      position?: number | null;
    };
    const ids = (xs?: (number | null)[]) => (xs ?? []).filter((x): x is number => x != null);
    return { allies: ids(d.allies), enemies: ids(d.enemies), position: d.position ?? null };
  } catch {
    return { allies: [], enemies: [], position: null };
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

type Plan = ReturnType<typeof useAsync<WithMeta<LiveItemPlan>>>;

function NextItems({ plan, core, counter, hasEnemies }: { plan: Plan; core: NextItem[]; counter: NextItem[]; hasEnemies: boolean }) {
  return (
    <Card className="space-y-3">
      <SectionTitle>Qué comprar ahora</SectionTitle>
      {!hasEnemies && <p className="text-[11px] text-ink-400">Marca los rivales en la pantalla Draft para tener en cuenta los ítems situacionales.</p>}
      {plan.error && <ErrorBox message={plan.error} />}
      {!plan.data && !plan.error && <Spinner label="Armando la build…" />}
      {plan.data && (
        <>
          <ItemList title="Siguiente de la build" items={core} empty="Ya tienes los ítems de la build." highlight />
          {hasEnemies && <ItemList title="Contra su draft" items={counter} empty="Nada en especial contra este draft." />}
        </>
      )}
      {plan.data && <MetaFooter meta={plan.data.meta} />}
    </Card>
  );
}

const AUTO_KEY = "dota-coach:ai-auto";
/** Cada cuánto pide consejo el modo automático, en segundos de reloj de la partida. */
const AUTO_EVERY = 180;

type Message = ChatMessage & Partial<Pick<CoachReply, "model" | "durationMs">>;

function AiCoach({ input, inProgress }: { input: CoachInput | null; inProgress: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO_KEY) === "1");
  const lastAsk = useRef<number | null>(null);
  const inputRef = useRef(input);
  inputRef.current = input;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, loading]);

  const request = useCallback(async (run: (i: CoachInput) => Promise<CoachReply>, before?: Message) => {
    const i = inputRef.current;
    if (!i) return;
    setLoading(true);
    setError(null);
    if (before) setMessages((m) => [...m, before]);
    try {
      const r = await run(i);
      setMessages((m) => [...m, { role: "coach", text: r.text, clock: i.clock, model: r.model, durationMs: r.durationMs }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const ask = useCallback(() => {
    if (inputRef.current) lastAsk.current = inputRef.current.clock;
    return request(askCoach);
  }, [request]);

  const send = () => {
    const q = question.trim();
    const i = inputRef.current;
    if (!q || !i || loading) return;
    setQuestion("");
    const history = messagesRef.current;
    void request((cur) => askChat(cur, history, q), { role: "user", text: q, clock: i.clock });
  };

  // Modo automático: un consejo cada 3 minutos de partida (se detiene con la pausa).
  const clock = input?.clock ?? null;
  useEffect(() => {
    if (!auto || !inProgress || loading || clock == null) return;
    if (lastAsk.current == null || clock - lastAsk.current >= AUTO_EVERY || clock < lastAsk.current) void ask();
  }, [auto, inProgress, loading, clock, ask]);

  const last = [...messages].reverse().find((m) => m.role === "coach");

  return (
    <Card className="space-y-3 ring-gold/30">
      <div className="flex items-center gap-3">
        <SectionTitle className="mb-0">Consejo de Claude</SectionTitle>
        <label className="ml-auto flex items-center gap-1.5 text-[11px] text-ink-300">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              setAuto(e.target.checked);
              localStorage.setItem(AUTO_KEY, e.target.checked ? "1" : "0");
            }}
          />
          Automático cada 3 min
        </label>
        <Button tone="gold" onClick={ask} disabled={loading || !input}>
          {loading ? "Pensando…" : "Pedir consejo"}
        </Button>
      </div>

      {messages.length === 0 && !error && (
        <p className="text-sm text-ink-400">
          Usa tu Claude Code (el comando <code>claude</code>, con tu sesión iniciada), sin API key. Pide un consejo, activa el modo automático o
          pregúntale lo que quieras abajo.
        </p>
      )}

      {messages.length > 0 && (
        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {messages.map((m, idx) =>
            m.role === "coach" ? (
              <div key={idx} className="rounded-md bg-ink-800 px-3 py-2 ring-1 ring-ink-700">
                <p className="text-[13px] leading-relaxed whitespace-pre-line text-ink-100">{m.text}</p>
                <p className="mt-1 text-[10px] text-ink-500">
                  {fmtTime(Math.max(0, m.clock))}
                  {m.durationMs ? ` · ${(m.durationMs / 1000).toFixed(1)} s` : ""}
                </p>
              </div>
            ) : (
              <div key={idx} className="ml-10 rounded-md bg-gold-dim/30 px-3 py-2 ring-1 ring-gold/30">
                <p className="text-[13px] leading-relaxed whitespace-pre-line text-ink-100">{m.text}</p>
                <p className="mt-1 text-right text-[10px] text-ink-500">Tú · {fmtTime(Math.max(0, m.clock))}</p>
              </div>
            ),
          )}
          {loading && <p className="animate-pulse text-[12px] text-ink-400">Claude está pensando…</p>}
          <div ref={bottom} />
        </div>
      )}

      {error && <ErrorBox message={error} />}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={messages.length ? "¿Por qué ese ítem? ¿Y si van 3 a mi línea?…" : "Pregúntale a Claude sobre tu partida…"}
          disabled={!input}
          className="h-9 min-w-0 flex-1 rounded-md bg-ink-900 px-3 text-sm ring-1 ring-ink-600 outline-none focus:ring-gold disabled:opacity-40"
        />
        <Button type="submit" tone="gold" disabled={loading || !input || !question.trim()}>
          Enviar
        </Button>
      </form>

      {last && (
        <p className="text-[10px] text-ink-500">
          Tu Claude Code{last.model ? ` (${last.model})` : ""} · solo con tus datos y el draft que marcaste · recuerda los últimos {HISTORY_LIMIT} mensajes
        </p>
      )}
    </Card>
  );
}

function Timers({ events }: { events: TimerEvent[] }) {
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
  const hero = gsi?.heroId ? heroById.get(gsi.heroId) : undefined;
  const { allies, enemies, position } = draftContext();
  const enemyHeroes = enemies.map((id) => heroById.get(id)).filter((h): h is HeroInfo => !!h);
  const enemyNames = enemyHeroes.map((e) => e.name);
  const removedItems = useAsync(() => coach.removedItemNames(), [coach]);
  const plan = useAsync(
    hero ? () => coach.liveItemPlan({ hero: hero.name, enemies: enemyNames, position: position ?? undefined }) : null,
    [coach, hero?.name, enemyNames.join(","), position],
  );
  if (!desktop) return <div className="p-5 text-sm text-ink-400">El panel en vivo solo funciona en la app de escritorio.</div>;
  if (!gsi || !gsi.matchId) {
    return (
      <div className="flex flex-1 justify-center overflow-y-auto p-6">
        <Setup />
      </div>
    );
  }

  const clock = gsi.clockTime ?? 0;
  const gold = gsi.gold ?? 0;
  const core = plan.data ? nextItems(plan.data.data, gsi.items, gold, "build") : [];
  const counter = plan.data ? nextItems(plan.data.data, gsi.items, gold, "situational") : [];
  const timers = upcomingTimers(clock);
  const coachInput: CoachInput | null = hero
    ? {
        patch: plan.data?.meta.patch ?? null,
        clock,
        phase: phaseLabel(gsi.gameState),
        daytime: gsi.daytime,
        hero: hero.name,
        position,
        level: gsi.level,
        alive: gsi.alive,
        gold: gsi.gold,
        kda: [gsi.kills ?? 0, gsi.deaths ?? 0, gsi.assists ?? 0],
        lastHits: gsi.lastHits,
        gpm: gsi.gpm,
        xpm: gsi.xpm,
        items: gsi.items.map((k) => plan.data?.data.parts[k]?.name ?? k),
        allies: allies.map((id) => heroById.get(id)?.name).filter((n): n is string => !!n && n !== hero.name),
        enemies: enemyNames,
        nextCore: core,
        nextCounter: counter,
        timers,
        removedItems: removedItems.data ?? [],
      }
    : null;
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
          <NextItems plan={plan} core={core} counter={counter} hasEnemies={enemyHeroes.length > 0} />
        ) : (
          <Card>
            <SectionTitle>Qué comprar ahora</SectionTitle>
            <p className="text-sm text-ink-400">Aparece cuando elijas tu héroe.</p>
          </Card>
        )}
        <Timers events={timers} />
      </div>

      <AiCoach key={gsi.matchId} input={coachInput} inProgress={gsi.gameState === PHASE.inProgress && !gsi.paused} />
    </div>
  );
}
