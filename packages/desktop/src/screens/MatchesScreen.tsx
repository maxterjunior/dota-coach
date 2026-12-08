import { type DotaCoach, type HeroInfo } from "@dota-coach/core";
import { useEffect, useMemo, useState } from "react";
import { Button, Card, ErrorBox, fmtTime, ItemIcon, MetaFooter, pct, SectionTitle, Spinner } from "../components/ui";
import { openExternal } from "../lib/platform";
import { useAsync } from "../lib/useAsync";

/**
 * Pantalla Mis partidas: tus últimas 20 partidas (necesita tu Steam account ID en
 * Ajustes) y la revisión de la que elijas: números clave, timings y 3 cosas a mejorar.
 */
function timeAgo(unixSec: number): string {
  const h = (Date.now() / 1000 - unixSec) / 3600;
  if (h < 1) return "hace minutos";
  if (h < 24) return `hace ${Math.floor(h)} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-md bg-ink-800 px-3 py-2 ring-1 ring-ink-700">
      <div className="text-[10px] tracking-wider text-ink-400 uppercase">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
      {sub && <div className="text-[10px] text-ink-400">{sub}</div>}
    </div>
  );
}

/**
 * Una partida recién terminada tarda unos minutos en aparecer en OpenDota, y más en
 * quedar parseada (wards, timings). Con `fresh` se vuelve a consultar sola: cada minuto
 * mientras dé error y cada 2 minutos mientras no esté parseada (hasta 15 intentos).
 */
function useFreshRetry(fresh: boolean, r: { error: string | null; data: { data: { parsed: boolean } } | null; loading: boolean; reload: () => void }) {
  const [tries, setTries] = useState(0);
  const waiting = fresh && !r.loading && tries < 15 && (r.error != null || (r.data != null && !r.data.data.parsed));
  const delay = r.error ? 60_000 : 120_000;
  const { reload } = r;
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => {
      setTries((n) => n + 1);
      reload();
    }, delay);
    return () => clearTimeout(t);
  }, [waiting, delay, reload]);
  return waiting;
}

function Review({ coach, matchId, accountId, fresh }: { coach: DotaCoach; matchId: number; accountId: number; fresh: boolean }) {
  const r = useAsync(() => coach.reviewMatch({ matchId, accountId }), [matchId, accountId]);
  const retrying = useFreshRetry(fresh, r);
  if (r.error) {
    return (
      <div className="space-y-2">
        <ErrorBox message={r.error} />
        {retrying && <p className="text-xs text-ink-400">Si la partida acaba de terminar, OpenDota tarda unos minutos en tenerla: reintento en 1 minuto…</p>}
      </div>
    );
  }
  if (!r.data) return <Spinner label="Analizando la partida…" />;
  const v = r.data.data;
  const bm = (k: string) => (v.benchmarks[k] !== undefined ? `percentil ${Math.round(v.benchmarks[k]! * 100)}` : undefined);

  return (
    <div className={`space-y-4 ${r.loading ? "opacity-60" : ""}`}>
      <div className="flex items-baseline gap-3">
        <h2 className="font-display text-xl">{v.hero}</h2>
        <span className={`text-sm font-semibold ${v.won ? "text-radiant" : "text-dire"}`}>{v.won ? "Victoria" : "Derrota"}</span>
        <span className="text-sm text-ink-400">
          {fmtTime(v.durationSec)} · {v.role === "core" ? "core" : "support"}
        </span>
        <div className="ml-auto flex gap-2">
          {!v.parsed && retrying && <span className="self-center text-[11px] text-ink-400">Esperando el análisis de OpenDota; se actualiza solo…</span>}
          {!v.parsed && <Button onClick={r.reload}>Volver a consultar</Button>}
          <Button onClick={() => openExternal(`https://www.opendota.com/matches/${v.matchId}`)}>OpenDota ↗</Button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        <Stat label="KDA" value={`${v.kda.kills}/${v.kda.deaths}/${v.kda.assists}`} />
        <Stat label="GPM" value={v.gpm} sub={bm("gold_per_min")} />
        <Stat label="XPM" value={v.xpm} sub={bm("xp_per_min")} />
        <Stat label="Last hits" value={`${v.lastHits}/${v.denies}`} sub={v.lastHitsAt10 != null ? `${v.lastHitsAt10} al min 10` : undefined} />
        <Stat label="Daño a héroes" value={v.heroDamage?.toLocaleString("es-ES") ?? "—"} sub={bm("hero_damage_per_min")} />
        <Stat label="Daño a torres" value={v.towerDamage?.toLocaleString("es-ES") ?? "—"} />
        <Stat label="Wards" value={`${v.wards.observers ?? "—"} / ${v.wards.sentries ?? "—"}`} sub="observers / sentries" />
        <Stat label="Participación" value={pct(v.teamfightParticipation, 0)} sub="en kills del equipo" />
      </div>

      <Card>
        <SectionTitle>Timings de ítems</SectionTitle>
        {v.itemTimings.length ? (
          <div className="flex flex-wrap gap-3">
            {v.itemTimings.map((t) => (
              <div key={t.key} className="flex flex-col items-center gap-1">
                <ItemIcon name={t.name} img={t.img} />
                <span className="font-mono text-[11px] text-ink-300">{fmtTime(t.time)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-ink-400">{v.parsed ? "Sin ítems grandes." : "Requiere que la partida esté parseada."}</p>
        )}
      </Card>

      <Card className="ring-gold/40">
        <SectionTitle>3 cosas para mejorar</SectionTitle>
        <ol className="space-y-2">
          {v.improvements.map((t, i) => (
            <li key={i} className="flex gap-3 text-[13px] leading-snug">
              <span className="font-display text-gold">{i + 1}</span>
              <span>{t}</span>
            </li>
          ))}
        </ol>
      </Card>
      <MetaFooter meta={r.data.meta} />
    </div>
  );
}

export function MatchesScreen({
  coach,
  heroes,
  accountId,
  focusMatchId,
  onOpenSettings,
}: {
  coach: DotaCoach;
  heroes: HeroInfo[];
  accountId: number | null;
  /** Partida recién terminada (por GSI): se abre su revisión aunque aún no esté en la lista. */
  focusMatchId?: number | null;
  onOpenSettings: () => void;
}) {
  const heroById = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const [selected, setSelected] = useState<number | null>(focusMatchId ?? null);
  useEffect(() => {
    if (focusMatchId) setSelected(focusMatchId);
  }, [focusMatchId]);
  const data = useAsync(
    accountId
      ? async () => {
          const player = await coach.getPlayer(accountId);
          const matches = await coach.getRecentMatches(accountId);
          return { player, matches };
        }
      : null,
    [coach, accountId],
  );

  if (!accountId) {
    return (
      <div className="flex flex-1 items-center justify-center p-10">
        <Card className="max-w-md space-y-3 text-center">
          <p className="text-sm text-ink-200">Para ver tus partidas, configura tu Steam account ID.</p>
          <p className="text-xs text-ink-400">
            Es el número que aparece en tu perfil de OpenDota (opendota.com/players/<b>número</b>). También sirve tu SteamID64 o el enlace del perfil.
          </p>
          <Button tone="gold" onClick={onOpenSettings}>
            Abrir ajustes
          </Button>
        </Card>
      </div>
    );
  }
  if (data.error) return <div className="p-5"><ErrorBox message={data.error} /></div>;
  if (!data.data) return <Spinner label="Cargando tus partidas…" />;

  const { player, matches } = data.data;
  const list = matches.data;
  const wins = list.filter((m) => m.won).length;
  const current = selected ?? list[0]?.match_id ?? null;

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-[420px] shrink-0 flex-col border-r border-ink-700 bg-ink-900/60">
        <div className="flex items-center gap-3 border-b border-ink-700 p-4">
          {player.data.avatar && <img src={player.data.avatar} alt="" className="size-12 rounded-md ring-1 ring-ink-600" />}
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{player.data.name}</div>
            <div className="text-xs text-ink-400">{player.data.rank ?? "Sin medalla"} · ID {player.data.accountId}</div>
          </div>
          <div className="text-right">
            <div className="text-sm">
              <span className="text-radiant">{wins}V</span> · <span className="text-dire">{list.length - wins}D</span>
            </div>
            <div className="text-[11px] text-ink-400">últimas {list.length}</div>
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {focusMatchId && !list.some((m) => m.match_id === focusMatchId) && (
            <li>
              <button
                type="button"
                onClick={() => setSelected(focusMatchId)}
                className={`flex w-full items-center border-l-2 px-4 py-3 text-left text-[13px] ${
                  current === focusMatchId ? "border-gold bg-ink-800" : "border-transparent hover:bg-ink-850"
                }`}
              >
                Partida recién terminada <span className="ml-auto text-[11px] text-ink-400">{focusMatchId}</span>
              </button>
            </li>
          )}
          {list.map((m) => {
            const h = heroById.get(m.hero_id);
            const active = m.match_id === current;
            return (
              <li key={m.match_id}>
                <button
                  type="button"
                  onClick={() => setSelected(m.match_id)}
                  className={`flex w-full items-center gap-3 border-l-2 px-4 py-2 text-left transition outline-none focus-visible:bg-ink-800 ${
                    active ? "border-gold bg-ink-800" : "border-transparent hover:bg-ink-850"
                  }`}
                >
                  {h && <img src={h.img} alt="" className="h-8 w-14 rounded-sm object-cover" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{m.hero}</div>
                    <div className="text-[11px] text-ink-400">
                      {timeAgo(m.start_time)} · {fmtTime(m.duration)}
                    </div>
                  </div>
                  <div className="text-right text-[12px]">
                    <div className={m.won ? "text-radiant" : "text-dire"}>{m.won ? "Victoria" : "Derrota"}</div>
                    <div className="text-ink-300">
                      {m.kills}/{m.deaths}/{m.assists} · {m.gold_per_min} GPM
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
          {list.length === 0 && <li className="p-4 text-sm text-ink-400">OpenDota no tiene partidas recientes de esta cuenta.</li>}
        </ul>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-5">
        {current ? <Review key={current} coach={coach} matchId={current} accountId={accountId} fresh={current === focusMatchId} /> : <p className="text-ink-400">Elige una partida.</p>}
      </main>
    </div>
  );
}
