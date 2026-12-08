import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState } from "react";

/**
 * Estado de tu partida que manda Dota 2 por Game State Integration (lo recibe la parte en
 * Rust, src-tauri/src/gsi.rs, y lo reenvía con el evento `gsi-state`). Solo datos de TU
 * héroe: nada del rival.
 */
export interface GsiState {
  matchId: string | null;
  gameState: string;
  /** Segundos de reloj de la partida (negativo antes del cuerno). */
  clockTime: number | null;
  daytime: boolean | null;
  paused: boolean | null;
  winTeam: string | null;
  accountId: string | null;
  team: string | null;
  heroId: number | null;
  level: number | null;
  alive: boolean | null;
  gold: number | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  lastHits: number | null;
  gpm: number | null;
  xpm: number | null;
  items: string[];
}

export interface GsiStatus {
  listening: boolean;
  dotaFound: boolean;
  installed: boolean;
  cfgPath: string | null;
}

/** Fases de la partida según GSI. */
export const PHASE = {
  draft: "DOTA_GAMERULES_STATE_HERO_SELECTION",
  strategy: "DOTA_GAMERULES_STATE_STRATEGY_TIME",
  preGame: "DOTA_GAMERULES_STATE_PRE_GAME",
  inProgress: "DOTA_GAMERULES_STATE_GAME_IN_PROGRESS",
  postGame: "DOTA_GAMERULES_STATE_POST_GAME",
} as const;

const PHASE_LABEL: Record<string, string> = {
  DOTA_GAMERULES_STATE_INIT: "Iniciando",
  DOTA_GAMERULES_STATE_WAIT_FOR_PLAYERS_TO_LOAD: "Esperando a los jugadores",
  DOTA_GAMERULES_STATE_HERO_SELECTION: "Selección de héroes",
  DOTA_GAMERULES_STATE_STRATEGY_TIME: "Tiempo de estrategia",
  DOTA_GAMERULES_STATE_TEAM_SHOWCASE: "Presentación de equipos",
  DOTA_GAMERULES_STATE_WAIT_FOR_MAP_TO_LOAD: "Cargando el mapa",
  DOTA_GAMERULES_STATE_PRE_GAME: "Antes del cuerno",
  DOTA_GAMERULES_STATE_GAME_IN_PROGRESS: "En partida",
  DOTA_GAMERULES_STATE_POST_GAME: "Partida terminada",
  DOTA_GAMERULES_STATE_DISCONNECT: "Desconectado",
};
export const phaseLabel = (s: string) => PHASE_LABEL[s] ?? (s ? s.replace("DOTA_GAMERULES_STATE_", "").toLowerCase() : "Sin partida");

/** Último estado recibido del juego, o null si todavía no llegó nada. Solo en la app de escritorio. */
export function useGsi(): { state: GsiState | null; at: number | null } {
  const [value, setValue] = useState<{ state: GsiState | null; at: number | null }>({ state: null, at: null });
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    listen<GsiState>("gsi-state", (e) => setValue({ state: e.payload, at: Date.now() })).then((u) => {
      if (cancelled) u();
      else unlisten = u;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);
  return value;
}

/** Si el .cfg de GSI está instalado en la carpeta de Dota, y para activarlo o desactivarlo. */
export function useGsiSetup() {
  const [status, setStatus] = useState<GsiStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (isTauri()) invoke<GsiStatus>("gsi_status").then(setStatus, (e) => setError(String(e)));
  }, []);
  const setEnabled = useCallback(async (enabled: boolean) => {
    setError(null);
    try {
      setStatus(await invoke<GsiStatus>("gsi_set_enabled", { enabled }));
    } catch (e) {
      setError(String(e));
    }
  }, []);
  return { status, error, setEnabled };
}
