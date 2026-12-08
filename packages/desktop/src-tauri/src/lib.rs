//! Parte nativa (Rust) de la app de escritorio.
//!
//! Casi toda la lógica vive en TypeScript (packages/core), que corre dentro de la
//! ventana. Rust solo aporta:
//!  - el plugin SQL (acceso al mismo cache.db que usa el servidor MCP),
//!  - el plugin HTTP (peticiones a OpenDota/STRATZ/GitHub/Valve sin restricciones CORS),
//!  - el plugin opener (abrir enlaces en tu navegador),
//!  - los plugins updater y process (buscar, instalar la versión nueva y reiniciar),
//!  - los comandos `load_config` y `save_config`, que leen y guardan la configuración compartida,
//!  - el receptor de Game State Integration (gsi.rs), con el estado de tu partida,
//!  - el comando `ask_claude_code` (claude_code.rs), que pide consejos a tu Claude Code.

mod claude_code;
mod gsi;

use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;
use tauri::Manager;

/// Configuración que recibe la interfaz. Sale de `<datos del usuario>/dota-coach/config.json`,
/// el mismo archivo que lee el servidor MCP.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppConfig {
    data_dir: String,
    config_path: String,
    db_path: String,
    open_dota_api_key: Option<String>,
    stratz_api_token: Option<String>,
    account_id: Option<u64>,
    pool: Vec<String>,
}

/// Carpeta de datos compartida con el servidor MCP:
/// Windows %APPDATA%\dota-coach, macOS ~/Library/Application Support/dota-coach,
/// Linux ~/.local/share/dota-coach.
fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .data_dir()
        .map(|d| d.join("dota-coach"))
        .map_err(|e| format!("No encuentro la carpeta de datos del usuario: {e}"))
}

/// Lee config.json como objeto JSON (vacío si no existe).
fn read_json(path: &PathBuf) -> Result<Value, String> {
    match std::fs::read_to_string(path) {
        Ok(text) => {
            let v: Value = serde_json::from_str(&text)
                .map_err(|e| format!("config.json tiene un error de formato: {e}"))?;
            if v.is_object() { Ok(v) } else { Err("config.json debe ser un objeto JSON".into()) }
        }
        Err(_) => Ok(Value::Object(Default::default())), // no existe: configuración vacía
    }
}

/// Texto no vacío de config.json (sin espacios alrededor).
fn string_key(json: &Value, key: &str) -> Option<String> {
    json.get(key)
        .and_then(Value::as_str)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

#[tauri::command]
fn load_config(app: tauri::AppHandle) -> Result<AppConfig, String> {
    let dir = data_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("No pude crear {}: {e}", dir.display()))?;
    let config_path = dir.join("config.json");
    let json = read_json(&config_path)?;

    let account_id = match json.get("accountId") {
        Some(Value::Number(n)) => n.as_u64(),
        Some(Value::String(s)) => s.trim().parse().ok(),
        _ => None,
    };
    let db_path = json
        .get("dbPath")
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| dir.join("cache.db"));

    Ok(AppConfig {
        data_dir: dir.display().to_string(),
        config_path: config_path.display().to_string(),
        db_path: db_path.display().to_string(),
        open_dota_api_key: string_key(&json, "openDotaApiKey"),
        stratz_api_token: string_key(&json, "stratzApiToken"),
        account_id,
        pool: json
            .get("pool")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect())
            .unwrap_or_default(),
    })
}

/// Guarda cambios en config.json. Solo acepta las claves conocidas y conserva el resto
/// del archivo (por ejemplo, dbPath). Un valor null borra la clave.
#[tauri::command]
fn save_config(app: tauri::AppHandle, changes: Value) -> Result<AppConfig, String> {
    const ALLOWED: [&str; 4] = ["openDotaApiKey", "stratzApiToken", "accountId", "pool"];
    let dir = data_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("No pude crear {}: {e}", dir.display()))?;
    let config_path = dir.join("config.json");
    let mut json = read_json(&config_path)?;
    let obj = json.as_object_mut().expect("read_json devuelve un objeto");
    let changes = changes.as_object().ok_or("Los cambios deben ser un objeto")?;
    for (key, value) in changes {
        if !ALLOWED.contains(&key.as_str()) {
            return Err(format!("Clave de configuración desconocida: {key}"));
        }
        if value.is_null() { obj.remove(key); } else { obj.insert(key.clone(), value.clone()); }
    }
    let text = serde_json::to_string_pretty(&json).map_err(|e| e.to_string())?;
    std::fs::write(&config_path, text + "\n")
        .map_err(|e| format!("No pude guardar {}: {e}", config_path.display()))?;
    load_config(app)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::new().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            gsi::start(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![load_config, save_config, gsi::gsi_status, gsi::gsi_set_enabled, claude_code::ask_claude_code])
        .run(tauri::generate_context!())
        .expect("error al iniciar la app de Tauri");
}
