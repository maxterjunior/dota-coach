import { Accordion } from "@base-ui/react/accordion";
import type { ChangeNote, DotaCoach } from "@dota-coach/core";
import { useState } from "react";
import { Button, ErrorBox, MetaFooter, SectionTitle, Spinner } from "../components/ui";
import { openExternal } from "../lib/platform";
import { useAsync } from "../lib/useAsync";

/**
 * Pantalla Parche: versión actual, fecha y qué héroes e ítems salieron buffeados,
 * nerfeados o con cambios mixtos. Cada uno se despliega para ver sus líneas de cambio.
 */
interface Entry {
  id: number;
  name: string;
  img?: string;
  icon?: string;
  changes: number;
  notes: ChangeNote[];
}

const DIR = { 1: "text-radiant", [-1]: "text-dire", 0: "text-ink-400" } as const;
const MARK = { 1: "▲", [-1]: "▼", 0: "•" } as const;

function ChangeList({ title, tone, entries, kind }: { title: string; tone: string; entries: Entry[]; kind: "hero" | "item" }) {
  return (
    <div className="min-w-0">
      <h3 className={`mb-2 text-xs font-semibold tracking-wider uppercase ${tone}`}>
        {title} <span className="text-ink-500">{entries.length}</span>
      </h3>
      {entries.length === 0 ? (
        <p className="text-xs text-ink-500">Ninguno.</p>
      ) : (
        <Accordion.Root className="space-y-1" multiple>
          {entries.map((e) => (
            <Accordion.Item key={e.id} className="overflow-hidden rounded-md bg-ink-850 ring-1 ring-ink-700">
              <Accordion.Header>
                <Accordion.Trigger className="group flex w-full items-center gap-2 px-2 py-1.5 text-left text-[13px] outline-none hover:bg-ink-800 focus-visible:ring-1 focus-visible:ring-gold">
                  {kind === "hero" && e.icon ? (
                    <img src={e.icon} alt="" className="size-6" />
                  ) : e.img ? (
                    <img src={e.img} alt="" className="h-5 w-7 rounded-sm object-cover" />
                  ) : null}
                  <span className="flex-1 truncate">{e.name}</span>
                  <span className="text-[10px] text-ink-500">{e.changes}</span>
                  <span className="text-ink-400 transition-transform group-data-panel-open:rotate-90">›</span>
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Panel className="h-[var(--accordion-panel-height)] overflow-hidden transition-[height] duration-150 data-ending-style:h-0 data-starting-style:h-0">
                <ul className="space-y-1 border-t border-ink-700 px-2.5 py-2 text-[12px] leading-snug text-ink-200">
                  {e.notes.map((n, i) => (
                    <li key={i} className="flex gap-1.5">
                      <span className={DIR[n.direction]}>{MARK[n.direction]}</span>
                      <span>
                        {n.label && <span className="text-gold/90">{n.label}: </span>}
                        {n.text}
                      </span>
                    </li>
                  ))}
                </ul>
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion.Root>
      )}
    </div>
  );
}

export function PatchScreen({ coach }: { coach: DotaCoach }) {
  const info = useAsync(() => coach.getPatchInfo(), [coach]);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);

  const refresh = async () => {
    setRefreshing(true);
    setRefreshMsg(null);
    try {
      const r = await coach.refreshData();
      setRefreshMsg(
        `Datos actualizados: parche ${r.data.patch}${r.data.patchChanged ? " (nuevo)" : ""}, ${r.data.clearedEntries} entradas de caché renovadas.`,
      );
      info.reload();
    } catch (e) {
      setRefreshMsg(`No se pudo actualizar: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRefreshing(false);
    }
  };

  if (info.error) return <div className="p-5"><ErrorBox message={info.error} /></div>;
  if (!info.data) return <Spinner label="Cargando notas del parche…" />;
  const d = info.data.data;

  return (
    <div className="flex-1 overflow-y-auto p-5">
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <div>
          <div className="font-display text-xs tracking-[0.25em] text-gold uppercase">Parche actual</div>
          <h1 className="font-display text-4xl tracking-wide">{d.patch}</h1>
          <p className="text-sm text-ink-300">
            Publicado el {new Date(d.releasedAt).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <Button onClick={() => openExternal(d.url)}>Notas oficiales ↗</Button>
          <Button tone="gold" onClick={refresh} disabled={refreshing}>
            {refreshing ? "Actualizando…" : "Actualizar datos"}
          </Button>
        </div>
      </div>
      {refreshMsg && <p className="mb-4 rounded bg-ink-850 px-3 py-2 text-sm text-ink-200 ring-1 ring-ink-700">{refreshMsg}</p>}

      <section className="mb-6">
        <SectionTitle>Héroes</SectionTitle>
        <div className="grid grid-cols-3 gap-4">
          <ChangeList title="Buffeados" tone="text-radiant" entries={d.heroes.buffed} kind="hero" />
          <ChangeList title="Nerfeados" tone="text-dire" entries={d.heroes.nerfed} kind="hero" />
          <ChangeList title="Mixtos / neutros" tone="text-ink-300" entries={d.heroes.mixed} kind="hero" />
        </div>
      </section>

      <section className="mb-6">
        <SectionTitle>Ítems</SectionTitle>
        <div className="grid grid-cols-3 gap-4">
          <ChangeList title="Buffeados" tone="text-radiant" entries={d.items.buffed} kind="item" />
          <ChangeList title="Nerfeados" tone="text-dire" entries={d.items.nerfed} kind="item" />
          <ChangeList title="Mixtos / neutros" tone="text-ink-300" entries={d.items.mixed} kind="item" />
        </div>
        <p className="mt-2 text-[11px] text-ink-500">Ítems neutrales con cambios: {d.neutralItemsChanged}.</p>
      </section>

      {d.general.length > 0 && (
        <section className="mb-6">
          <SectionTitle>Cambios generales</SectionTitle>
          <Accordion.Root className="space-y-1" multiple>
            {d.general.map((g, i) => (
              <Accordion.Item key={i} className="overflow-hidden rounded-md bg-ink-850 ring-1 ring-ink-700">
                <Accordion.Header>
                  <Accordion.Trigger className="group flex w-full items-center gap-2 px-3 py-2 text-left text-sm outline-none hover:bg-ink-800 focus-visible:ring-1 focus-visible:ring-gold">
                    <span className="flex-1">{g.title || "General"}</span>
                    <span className="text-[11px] text-ink-500">{g.lines.length} cambios</span>
                    <span className="text-ink-400 transition-transform group-data-panel-open:rotate-90">›</span>
                  </Accordion.Trigger>
                </Accordion.Header>
                <Accordion.Panel className="h-[var(--accordion-panel-height)] overflow-hidden transition-[height] duration-150 data-ending-style:h-0 data-starting-style:h-0">
                  <ul className="space-y-1 border-t border-ink-700 px-3 py-2 text-[12px] text-ink-200">
                    {g.lines.map((l, j) => (
                      <li key={j}>· {l}</li>
                    ))}
                  </ul>
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion.Root>
        </section>
      )}

      <p className="mb-3 text-[11px] text-ink-500">
        La clasificación buff/nerf es automática (compara los valores «de X a Y» de cada línea) y puede equivocarse en cambios complejos.
      </p>
      <MetaFooter meta={info.data.meta} />
    </div>
  );
}
