//! Game State Integration (GSI) de Dota 2: el estado de TU partida para el panel en vivo.
//!
//! Dota manda el estado del juego por HTTP a `127.0.0.1:47001` si encuentra nuestro
//! `.cfg` en su carpeta `cfg/gamestate_integration` (y se lanzó con
//! `-gamestateintegration`). De cada mensaje tomamos la fase y el reloj de la partida y
//! los datos de tu héroe (oro, nivel, KDA, ítems) y se los pasamos a la interfaz con el
//! evento `gsi-state` cuando cambian.
//!
//! GSI solo da datos de tu propio héroe: nada del rival (lo comprobamos con
//! tools/gsi-probe; durante el draft ni siquiera llegan los picks). No leemos la memoria
//! del juego ni dibujamos sobre él: el panel se muestra en la ventana de la app.

use serde::Serialize;
use serde_json::Value;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const ADDR: &str = "127.0.0.1:47001";
const TOKEN: &str = "dota-coach";
const CFG_NAME: &str = "gamestate_integration_dotacoach.cfg";

static LISTENING: AtomicBool = AtomicBool::new(false);
static LAST: Mutex<Option<String>> = Mutex::new(None);

/// Lo que recibe la interfaz (evento `gsi-state`).
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct GsiState {
    match_id: Option<String>,
    game_state: String,
    /// Reloj de la partida en segundos (negativo antes del cuerno).
    clock_time: Option<i64>,
    daytime: Option<bool>,
    paused: Option<bool>,
    win_team: Option<String>,
    account_id: Option<String>,
    team: Option<String>,
    hero_id: Option<i64>,
    level: Option<i64>,
    alive: Option<bool>,
    gold: Option<i64>,
    kills: Option<i64>,
    deaths: Option<i64>,
    assists: Option<i64>,
    last_hits: Option<i64>,
    gpm: Option<i64>,
    xpm: Option<i64>,
    /// Ítems que tienes (inventario, mochila, alijo y neutral), sin el prefijo `item_`.
    items: Vec<String>,
}

fn cfg_text() -> String {
    format!(
        r#""Dota Coach"
{{
    "uri"           "http://{ADDR}/"
    "timeout"       "5.0"
    "buffer"        "0.5"
    "throttle"      "1.0"
    "heartbeat"     "30.0"
    "data"
    {{
        "provider"      "0"
        "map"           "1"
        "player"        "1"
        "hero"          "1"
        "abilities"     "0"
        "items"         "1"
        "draft"         "0"
        "wearables"     "0"
    }}
    "auth"
    {{
        "token"         "{TOKEN}"
    }}
}}
"#
    )
}

/// Arranca el receptor en un hilo. Si el puerto está ocupado (p. ej. por tools/gsi-probe)
/// no hace nada: el resto de la app funciona igual.
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let listener = match TcpListener::bind(ADDR) {
            Ok(l) => l,
            Err(e) => {
                eprintln!("[gsi] no pude escuchar en {ADDR}: {e}");
                return;
            }
        };
        LISTENING.store(true, Ordering::Relaxed);
        for stream in listener.incoming().flatten() {
            if let Some(body) = read_request(stream) {
                handle(&app, &body);
            }
        }
    });
}

/// Lee una petición HTTP y responde 200. Devuelve el cuerpo.
fn read_request(mut stream: TcpStream) -> Option<String> {
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut len = 0usize;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).ok()? == 0 {
            return None;
        }
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            if k.eq_ignore_ascii_case("content-length") {
                len = v.trim().parse().ok()?;
            }
        }
    }
    if len > 1_000_000 {
        return None;
    }
    let mut body = vec![0u8; len];
    reader.read_exact(&mut body).ok()?;
    let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    String::from_utf8(body).ok()
}

fn handle(app: &AppHandle, body: &str) {
    let Ok(v) = serde_json::from_str::<Value>(body) else { return };
    if v.pointer("/auth/token").and_then(Value::as_str) != Some(TOKEN) {
        return;
    }
    let as_text = |p: &str| match v.pointer(p) {
        Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    };
    let int = |p: &str| v.pointer(p).and_then(Value::as_i64);
    let boolean = |p: &str| v.pointer(p).and_then(Value::as_bool);
    let items = v
        .get("items")
        .and_then(Value::as_object)
        .map(|slots| {
            slots
                .values()
                .filter_map(|it| it.get("name").and_then(Value::as_str))
                .filter_map(|n| n.strip_prefix("item_"))
                .map(String::from)
                .collect()
        })
        .unwrap_or_default();
    let state = GsiState {
        match_id: as_text("/map/matchid").filter(|m| m != "0"),
        game_state: as_text("/map/game_state").unwrap_or_default(),
        clock_time: int("/map/clock_time"),
        daytime: boolean("/map/daytime"),
        paused: boolean("/map/paused"),
        win_team: as_text("/map/win_team"),
        account_id: as_text("/player/accountid"),
        team: as_text("/player/team_name"),
        hero_id: int("/hero/id").filter(|&id| id > 0),
        level: int("/hero/level"),
        alive: boolean("/hero/alive"),
        gold: int("/player/gold"),
        kills: int("/player/kills"),
        deaths: int("/player/deaths"),
        assists: int("/player/assists"),
        last_hits: int("/player/last_hits"),
        gpm: int("/player/gpm"),
        xpm: int("/player/xpm"),
        items,
    };
    // Solo avisamos si algo cambió (con el heartbeat el juego repite el mismo estado).
    let Ok(key) = serde_json::to_string(&state) else { return };
    let mut last = LAST.lock().unwrap();
    if last.as_deref() == Some(key.as_str()) {
        return;
    }
    *last = Some(key);
    let _ = app.emit("gsi-state", state);
}

/// Carpetas de Steam posibles en este sistema.
fn steam_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    for var in ["ProgramFiles(x86)", "ProgramFiles"] {
        if let Ok(p) = std::env::var(var) {
            roots.push(PathBuf::from(p).join("Steam"));
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        let home = PathBuf::from(home);
        roots.push(home.join(".steam/steam"));
        roots.push(home.join(".local/share/Steam"));
        roots.push(home.join("Library/Application Support/Steam"));
    }
    roots
}

/// Carpeta `cfg` de Dota 2, buscando en las bibliotecas de Steam (libraryfolders.vdf).
fn dota_cfg_dir() -> Option<PathBuf> {
    let mut libraries = Vec::new();
    for root in steam_roots() {
        libraries.push(root.clone());
        if let Ok(vdf) = std::fs::read_to_string(root.join("steamapps/libraryfolders.vdf")) {
            for line in vdf.lines() {
                let parts: Vec<&str> = line.split('"').collect();
                // Línea:   "path"   "D:\\SteamLibrary"
                if parts.len() >= 4 && parts[1] == "path" {
                    libraries.push(PathBuf::from(parts[3].replace("\\\\", "\\")));
                }
            }
        }
    }
    libraries
        .into_iter()
        .map(|l| l.join("steamapps/common/dota 2 beta/game/dota/cfg"))
        .find(|p| p.is_dir())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GsiStatus {
    /// La app está recibiendo en 127.0.0.1:47001.
    listening: bool,
    /// Encontramos la carpeta de Dota 2.
    dota_found: bool,
    /// Nuestro .cfg está instalado y al día (panel en vivo activado).
    installed: bool,
    cfg_path: Option<String>,
}

#[tauri::command]
pub fn gsi_status() -> GsiStatus {
    let file = dota_cfg_dir().map(|d| d.join("gamestate_integration").join(CFG_NAME));
    GsiStatus {
        listening: LISTENING.load(Ordering::Relaxed),
        dota_found: file.is_some(),
        installed: file.as_ref().is_some_and(|f| std::fs::read_to_string(f).is_ok_and(|t| t == cfg_text())),
        cfg_path: file.map(|f| f.display().to_string()),
    }
}

/// Activa (instala el .cfg en la carpeta de Dota) o desactiva (lo borra) el panel en vivo.
#[tauri::command]
pub fn gsi_set_enabled(enabled: bool) -> Result<GsiStatus, String> {
    let dir = dota_cfg_dir()
        .ok_or("No encontré Dota 2 en las bibliotecas de Steam.")?
        .join("gamestate_integration");
    let file = dir.join(CFG_NAME);
    if enabled {
        std::fs::create_dir_all(&dir).map_err(|e| format!("No pude crear {}: {e}", dir.display()))?;
        std::fs::write(&file, cfg_text()).map_err(|e| format!("No pude escribir {}: {e}", file.display()))?;
    } else if file.exists() {
        std::fs::remove_file(&file).map_err(|e| format!("No pude borrar {}: {e}", file.display()))?;
    }
    Ok(gsi_status())
}
