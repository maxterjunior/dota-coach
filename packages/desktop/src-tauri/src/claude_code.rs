//! Consejos del panel En vivo con tu Claude Code (el comando `claude`), sin API key:
//! usa la sesión con la que ya iniciaste en Claude Code.
//!
//! Se lanza en modo no interactivo (`claude -p`), sin herramientas ni servidores MCP y
//! sin guardar la sesión: solo recibe el resumen de la partida y devuelve texto.

use serde::Serialize;
use serde_json::Value;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachReply {
    text: String,
    /// Modelo que respondió (el que tengas por defecto en Claude Code).
    model: Option<String>,
    duration_ms: Option<u64>,
}

/// Rutas donde suele quedar `claude` si no está en el PATH de la app.
fn candidates() -> Vec<PathBuf> {
    let mut out = vec![PathBuf::from("claude")];
    let env = |k: &str| std::env::var(k).ok().map(PathBuf::from);
    if let Some(p) = env("LOCALAPPDATA") {
        out.push(p.join("Microsoft/WinGet/Links/claude.exe"));
    }
    if let Some(p) = env("USERPROFILE").or_else(|| env("HOME")) {
        out.push(p.join(".local/bin/claude.exe"));
        out.push(p.join(".local/bin/claude"));
        out.push(p.join(".claude/local/claude"));
    }
    out
}

fn command(exe: &PathBuf) -> Command {
    let mut cmd = Command::new(exe);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000; // sin ventana de consola
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn run(system: &str, prompt: &str, cwd: PathBuf) -> Result<CoachReply, String> {
    let mut last_err = None;
    for exe in candidates() {
        let spawned = command(&exe)
            .args([
                "-p",
                "--output-format",
                "json",
                "--tools",
                "",
                "--strict-mcp-config",
                "--no-session-persistence",
                "--effort",
                "low",
                "--system-prompt",
                system,
            ])
            .current_dir(&cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn();
        let mut child = match spawned {
            Ok(c) => c,
            Err(e) => {
                last_err = Some(e);
                continue;
            }
        };
        // El prompt va por stdin para no pelear con las comillas de la línea de comandos.
        if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(prompt.as_bytes()).map_err(|e| e.to_string())?;
        }
        let out = child.wait_with_output().map_err(|e| e.to_string())?;
        let stdout = String::from_utf8_lossy(&out.stdout);
        let Ok(json) = serde_json::from_str::<Value>(stdout.trim()) else {
            let err = String::from_utf8_lossy(&out.stderr);
            let detail = err.lines().find(|l| !l.trim().is_empty()).unwrap_or("sin detalle");
            return Err(format!("Claude Code no respondió bien: {detail}"));
        };
        let text = json.get("result").and_then(Value::as_str).unwrap_or("").trim().to_string();
        if json.get("is_error").and_then(Value::as_bool) == Some(true) {
            return Err(if text.is_empty() { "Claude Code devolvió un error.".into() } else { format!("Claude Code: {text}") });
        }
        if text.is_empty() {
            return Err("Claude Code no devolvió un consejo. Prueba de nuevo.".into());
        }
        let model = json
            .get("modelUsage")
            .and_then(Value::as_object)
            .and_then(|m| m.keys().next().cloned());
        return Ok(CoachReply { text, model, duration_ms: json.get("duration_ms").and_then(Value::as_u64) });
    }
    Err(format!(
        "No encontré Claude Code (el comando `claude`). Instálalo e inicia sesión una vez en una terminal. ({})",
        last_err.map(|e| e.to_string()).unwrap_or_default()
    ))
}

/// Pide un consejo a Claude Code. Corre fuera del hilo principal porque tarda unos segundos.
#[tauri::command]
pub async fn ask_claude_code(app: tauri::AppHandle, system: String, prompt: String) -> Result<CoachReply, String> {
    use tauri::Manager;
    // Carpeta neutra: así no carga el CLAUDE.md de ningún proyecto.
    let cwd = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("claude-code");
    std::fs::create_dir_all(&cwd).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || run(&system, &prompt, cwd))
        .await
        .map_err(|e| e.to_string())?
}
