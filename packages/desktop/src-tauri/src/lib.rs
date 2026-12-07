//! Parte nativa (Rust) de la app de escritorio.
//!
//! Casi toda la lógica vive en TypeScript (packages/core), que corre dentro de la
//! ventana. Rust solo aporta:
//!  - el plugin SQL (acceso al mismo cache.db que usa el servidor MCP),
//!  - el plugin HTTP (peticiones a OpenDota/GitHub/Valve sin restricciones CORS),
//!  - el comando `load_config`, que lee la configuración compartida.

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

#[tauri::command]
fn load_config(app: tauri::AppHandle) -> Result<AppConfig, String> {
    let dir = data_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("No pude crear {}: {e}", dir.display()))?;
    let config_path = dir.join("config.json");

    let json: Value = match std::fs::read_to_string(&config_path) {
        Ok(text) => serde_json::from_str(&text)
            .map_err(|e| format!("config.json tiene un error de formato: {e}"))?,
        Err(_) => Value::Object(Default::default()), // no existe: configuración vacía
    };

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
        open_dota_api_key: json
            .get("openDotaApiKey")
            .and_then(Value::as_str)
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()),
        account_id,
        pool: json
            .get("pool")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect())
            .unwrap_or_default(),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::new().build())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![load_config])
        .run(tauri::generate_context!())
        .expect("error al iniciar la app de Tauri");
}
