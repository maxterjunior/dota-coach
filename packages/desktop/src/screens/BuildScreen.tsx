import type { BuildItem, DotaCoach, HeroInfo } from "@dota-coach/core";
import { useEffect, useMemo, useState } from "react";
import { HeroPortrait } from "../components/HeroPortrait";
import { HeroSearch } from "../components/HeroSearch";
import { PositionPicker } from "../components/PositionPicker";
import { Button, Card, ErrorBox, ItemIcon, MetaFooter, pct, pp, SectionTitle, Spinner } from "../components/ui";
import { useAsync } from "../lib/useAsync";

/**
 * Pantalla Build: eliges tu héroe (y opcionalmente posición y rivales) y ves
 * sus estadísticas, los ítems por fase, los situacionales contra ese draft y sus
 * mejores/peores matchups.
 */
const KEY = "dota-coach:build";
interface BuildPrefs {
  heroId: number | null;
  position: number | null;
  enemies: number[];
}

/** Precarga desde la URL (útil en modo navegador): `#s=build&h=1&p=1&e=44,26`. */
function fromHash(): BuildPrefs | null {
  const params = new URLSearchParams(location.hash.slice(1));
  const h = Number(params.get("h"));
  if (!Number.isInteger(h) || h <= 0) return null;
  const p = Number(params.get("p"));
  const enemies = (params.get("e") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  return { heroId: h, position: p >= 1 && p <= 5 ? p : null, enemies };
}

function loadPrefs(): BuildPrefs {
  const hashed = fromHash();
  if (hashed) return hashed;
  try {
    return { heroId: null, position: null, enemies: [], ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { heroId: null, position: null, enemies: [] };
  }
}

/** Rivales guardados en la pantalla Draft (mismo localStorage). */
function draftEnemies(): number[] {
  try {
    const d = JSON.parse(localStorage.getItem("dota-coach:draft") ?? "{}") as { enemies?: (number | null)[] };
    return (d.enemies ?? []).filter((x): x is number => x != null);
  } catch {
    return [];
  }
}

const PHASES: { key: "start" | "early" | "mid" | "late"; label: string; hint: string }[] = [
  { key: "start", label: "Inicio", hint: "Compra inicial" },
  { key: "early", label: "Early", hint: "Primeros 10-15 min" },
  { key: "mid", label: "Mid", hint: "Ítems núcleo" },
  { key: "late", label: "Late", hint: "Cierre de partida" },
];

function Phase({ label, hint, items }: { label: string; hint: string; items: BuildItem[] }) {
  return (
    <Card>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-sm font-semibold text-ink-100">{label}</span>
        <span className="text-[10px] text-ink-500">{hint}</span>
      </div>
      {items.length ? (
        <ul className="space-y-1.5">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-2">
              <ItemIcon name={i.name} img={i.img} cost={i.cost} />
              <div className="min-w-0">
                <div className="truncate text-[13px]">{i.name}</div>
                <div className="text-[10px] text-ink-400">{i.cost ? `${i.cost} de oro` : "—"}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-ink-500">Sin datos.</p>
      )}
    </Card>
  );
}

export function BuildScreen({ coach, heroes }: { coach: DotaCoach; heroes: HeroInfo[] }) {
  const [prefs, setPrefs] = useState<BuildPrefs>(loadPrefs);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(prefs)), [prefs]);
  const heroById = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const hero = prefs.heroId != null ? heroById.get(prefs.heroId) : undefined;
  const enemyHeroes = prefs.enemies.map((id) => heroById.get(id)).filter((h): h is HeroInfo => !!h);
  const taken = new Set([...(prefs.heroId ? [prefs.heroId] : []), ...prefs.enemies]);

  const result = useAsync(
    hero
      ? async () => {
          const build = await coach.suggestBuild({
            hero: hero.key,
            enemies: enemyHeroes.map((h) => h.key),
            position: prefs.position ?? undefined,
          });
          const stats = await coach.getHeroStats(hero.key);
          const matchups = await coach.getMatchups(hero.key, 6);
          return { build, stats, matchups };
        }
      : null,
    [hero?.id, prefs.enemies.join(","), prefs.position],
  );

  const setEnemies = (enemies: number[]) => setPrefs((p) => ({ ...p, enemies: enemies.slice(0, 5) }));
  const d = result.data;

  return (
    <div className="flex min-h-0 flex-1">
      {/* Controles */}
      <aside className="w-80 shrink-0 space-y-5 overflow-y-auto border-r border-ink-700 bg-ink-900/60 p-4">
        <div>
          <SectionTitle>Tu héroe</SectionTitle>
          <HeroSearch
            heroes={heroes}
            taken={new Set(prefs.enemies)}
            onPick={(h) => setPrefs((p) => ({ ...p, heroId: h.id }))}
            placeholder="Elige tu héroe…"
            widthClass="w-full"
          />
          {hero && (
            <div className="mt-2 overflow-hidden rounded-md ring-1 ring-gold/50">
              <HeroPortrait hero={hero} />
            </div>
          )}
        </div>
        <div>
          <SectionTitle>Posición (opcional)</SectionTitle>
          <PositionPicker
            label=""
            value={prefs.position ? [prefs.position] : []}
            onChange={(v) => setPrefs((p) => ({ ...p, position: v[0] ?? null }))}
          />
          <p className="mt-1 text-[11px] text-ink-500">Define si los situacionales son de core (1-3) o de support (4-5).</p>
        </div>
        <div>
          <SectionTitle>Rivales</SectionTitle>
          <HeroSearch
            heroes={heroes}
            taken={taken}
            onPick={(h) => setEnemies([...prefs.enemies, h.id])}
            placeholder={prefs.enemies.length >= 5 ? "Ya hay 5 rivales" : "Agregar rival…"}
            widthClass="w-full"
          />
          <div className="mt-2 grid grid-cols-5 gap-1">
            {enemyHeroes.map((h) => (
              <button
                key={h.id}
                type="button"
                title={`Quitar ${h.name}`}
                onClick={() => setEnemies(prefs.enemies.filter((id) => id !== h.id))}
                className="overflow-hidden rounded-sm ring-1 ring-dire/60 hover:opacity-60"
              >
                <HeroPortrait hero={h} />
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Button onClick={() => setEnemies(draftEnemies())}>Usar rivales del draft</Button>
            {prefs.enemies.length > 0 && <Button onClick={() => setEnemies([])}>Quitar todos</Button>}
          </div>
        </div>
      </aside>

      {/* Resultado */}
      <main className="min-w-0 flex-1 overflow-y-auto p-5">
        {!hero ? (
          <div className="flex h-full items-center justify-center text-ink-400">Elige un héroe para ver su build.</div>
        ) : result.error ? (
          <ErrorBox message={result.error} />
        ) : !d ? (
          <Spinner label="Buscando la build…" />
        ) : (
          <div className={`space-y-5 transition-opacity ${result.loading ? "opacity-60" : ""}`}>
            {/* Cabecera del héroe */}
            <div className="flex items-center gap-5">
              <div className="w-48 overflow-hidden rounded-md ring-1 ring-ink-600">
                <HeroPortrait hero={hero} />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-2xl tracking-wide">{hero.name}</h1>
                <p className="text-sm text-ink-300">
                  {d.build.data.role === "core" ? "Core" : "Support"} · {hero.roles.join(", ")}
                </p>
                <p className="mt-1 text-sm">
                  Winrate <span className="font-semibold text-gold">{pct(d.stats.data.overall.winrate)}</span>{" "}
                  <span className="text-ink-400">en {d.stats.data.overall.games.toLocaleString("es-ES")} partidas</span>
                </p>
              </div>
              <div className="flex items-end gap-1.5" aria-label="Winrate por rango">
                {d.stats.data.brackets.map((b) => {
                  const wr = b.winrate ?? 0.5;
                  const h = Math.max(6, Math.min(60, (wr - 0.4) * 300));
                  return (
                    <div key={b.bracket} className="flex flex-col items-center gap-1" title={`${b.bracket}: ${pct(b.winrate)} (${b.games} partidas)`}>
                      <span className="text-[9px] text-ink-400">{pct(b.winrate, 0)}</span>
                      <div className={`w-5 rounded-sm ${wr >= 0.5 ? "bg-radiant/70" : "bg-dire/70"}`} style={{ height: h }} />
                      <span className="text-[9px] text-ink-500">{b.bracket.slice(0, 3)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Ítems por fase */}
            <section>
              <SectionTitle>Ítems por fase</SectionTitle>
              <div className="grid grid-cols-4 gap-3">
                {PHASES.map((ph) => (
                  <Phase key={ph.key} label={ph.label} hint={ph.hint} items={d.build.data.phases[ph.key]} />
                ))}
              </div>
            </section>

            {/* Situacionales */}
            <section>
              <SectionTitle>Situacionales contra este draft</SectionTitle>
              {d.build.data.situational.length ? (
                <div className="grid grid-cols-2 gap-2">
                  {d.build.data.situational.map((s) => (
                    <Card key={s.key} className="flex items-start gap-3">
                      <ItemIcon name={s.name} img={itemImg(s.key)} cost={s.cost} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold">
                          {s.name} <span className="text-[11px] font-normal text-ink-400">{s.cost ? `${s.cost} de oro` : ""}</span>
                        </div>
                        <ul className="text-[12px] leading-snug text-ink-300">
                          {s.reasons.map((r) => (
                            <li key={r}>· {r}</li>
                          ))}
                        </ul>
                      </div>
                    </Card>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-ink-400">
                  {enemyHeroes.length ? "Nada especial: sigue la build estándar." : "Agrega rivales para ver ítems situacionales."}
                </p>
              )}
            </section>

            {/* Matchups */}
            <section className="grid grid-cols-2 gap-3">
              {(["best", "worst"] as const).map((k) => (
                <Card key={k}>
                  <SectionTitle>{k === "best" ? "Le va bien contra" : "Sufre contra"}</SectionTitle>
                  <ul className="space-y-1">
                    {d.matchups.data[k].map((m) => {
                      const h = heroById.get(m.heroId);
                      return (
                        <li key={m.heroId} className="flex items-center gap-2 text-[13px]">
                          {h && <img src={h.icon} alt="" className="size-6" />}
                          <span className="flex-1 truncate">{m.name}</span>
                          <span className={m.advantage >= 0 ? "text-radiant" : "text-dire"}>{pp(m.advantage)}</span>
                          <span className="w-20 text-right text-[11px] text-ink-500">{m.games} part.</span>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              ))}
            </section>

            <MetaFooter meta={{ ...d.build.meta, warnings: [...new Set([...d.build.meta.warnings, ...d.matchups.meta.warnings])] }} />
          </div>
        )}
      </main>
    </div>
  );
}

/** Imagen de un ítem a partir de su clave (mismo CDN que usa la build). */
function itemImg(key: string) {
  return `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/items/${key}.png`;
}
