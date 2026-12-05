//! Instala/quita nuestros hooks en el `settings.json` de UNA cuenta.
//! Reglas: abortar si el archivo no se entiende, no tocar hooks ajenos,
//! backup único antes de la primera escritura, escritura atómica.
use serde_json::{json, Value};
use std::{fs, io::Write, path::{Path, PathBuf}};

/// Eventos que observamos (los que alimentan `Store::apply`).
pub const EVENTS: [&str; 6] = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Notification", "Stop"];
pub const EVENTS_WITH_END: [&str; 1] = ["SessionEnd"];
const MARKER: &str = "colmena-hook";

#[derive(Debug, PartialEq)]
pub enum Outcome { Changed { backup: Option<PathBuf> }, Unchanged }

#[derive(Debug)]
pub struct InstallError(pub String);
impl std::fmt::Display for InstallError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str(&self.0) }
}
pub(crate) type R<T> = Result<T, InstallError>;
pub(crate) fn err<T>(m: impl Into<String>) -> R<T> { Err(InstallError(m.into())) }

fn is_ours(cmd: &str) -> bool {
    // El primer token (el ejecutable) debe terminar en el marcador. Un `.exe` de Windows también.
    let cmd = cmd.trim_start();
    let first = match cmd.strip_prefix('"') {
        Some(rest) => rest.split('"').next().unwrap_or(""), // entre comillas: puede llevar espacios
        None => cmd.split(' ').next().unwrap_or(""),
    };
    let base = first.rsplit(['/', '\\']).next().unwrap_or("");
    base.strip_suffix(".exe").unwrap_or(base) == MARKER
}

fn entry(command: &str) -> Value {
    json!({ "hooks": [{ "type": "command", "command": command, "timeout": 5 }] })
}

fn entry_is_ours(e: &Value) -> bool {
    e["hooks"].as_array().is_some_and(|hs| hs.iter().any(|h| h["command"].as_str().is_some_and(is_ours)))
}

pub(crate) fn read(path: &Path) -> R<Value> {
    match fs::read_to_string(path) {
        Ok(t) if t.trim().is_empty() => Ok(json!({})),
        Ok(t) => serde_json::from_str(&t).map_err(|e| InstallError(format!("{} no es JSON válido ({e}); no se toca", path.display()))),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(json!({})),
        Err(e) => err(format!("no se pudo leer {}: {e}", path.display())),
    }
}

pub(crate) fn write_atomic(path: &Path, v: &Value, backup: bool) -> R<Option<PathBuf>> {
    let io = |e: std::io::Error| InstallError(format!("{}: {e}", path.display()));
    let mut made = None;
    if backup && path.exists() {
        let b = path.with_extension("json.colmena.backup");
        // create_new: si ya hay backup NO se pisa; el primero es el original del usuario.
        if let Ok(mut f) = fs::OpenOptions::new().write(true).create_new(true).open(&b) {
            f.write_all(&fs::read(path).map_err(io)?).map_err(io)?;
            made = Some(b);
        }
    }
    if let Some(dir) = path.parent() { fs::create_dir_all(dir).map_err(io)?; }
    let tmp = path.with_extension("json.colmena.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(v).unwrap() + "\n").map_err(io)?;
    #[cfg(unix)]
    if let Ok(m) = fs::metadata(path) { let _ = fs::set_permissions(&tmp, m.permissions()); }
    fs::rename(&tmp, path).map_err(io)?;
    Ok(made)
}

pub fn is_installed(settings: &Path) -> bool {
    read(settings).ok().is_some_and(|v| {
        v["hooks"].as_object().is_some_and(|o| o.values().any(|a| a.as_array().is_some_and(|a| a.iter().any(entry_is_ours))))
    })
}

pub fn install(settings: &Path, hook_command: &str) -> R<Outcome> {
    let mut v = read(settings)?;
    if !v.is_object() { return err("settings.json no es un objeto; no se toca"); }
    let hooks = v.as_object_mut().unwrap().entry("hooks").or_insert_with(|| json!({}));
    let Some(hooks) = hooks.as_object_mut() else { return err("`hooks` no es un objeto; arreglalo o quitalo") };
    let mut changed = false;
    for ev in EVENTS.iter().chain(EVENTS_WITH_END.iter()) {
        let arr = hooks.entry(*ev).or_insert_with(|| json!([]));
        let Some(arr) = arr.as_array_mut() else { return err(format!("`hooks.{ev}` no es un array; arreglalo o quitalo")) };
        let ours: Vec<usize> = arr.iter().enumerate().filter(|(_, e)| entry_is_ours(e)).map(|(i, _)| i).collect();
        let want = entry(hook_command);
        if ours.len() == 1 && arr[ours[0]] == want { continue; }
        for i in ours.into_iter().rev() { arr.remove(i); } // reinstalar = reemplazar la nuestra, nunca duplicar
        arr.push(want);
        changed = true;
    }
    if !changed { return Ok(Outcome::Unchanged); }
    Ok(Outcome::Changed { backup: write_atomic(settings, &v, true)? })
}

pub fn uninstall(settings: &Path) -> R<Outcome> {
    if !settings.exists() { return Ok(Outcome::Unchanged); }
    let mut v = read(settings)?;
    let Some(hooks) = v.get_mut("hooks").and_then(Value::as_object_mut) else { return Ok(Outcome::Unchanged) };
    let mut changed = false;
    for arr in hooks.values_mut().filter_map(Value::as_array_mut) {
        let n = arr.len();
        arr.retain(|e| !entry_is_ours(e));
        changed |= arr.len() != n;
    }
    hooks.retain(|_, a| !a.as_array().is_some_and(Vec::is_empty)); // no dejar eventos vacíos
    if v["hooks"].as_object().is_some_and(|o| o.is_empty()) { v.as_object_mut().unwrap().remove("hooks"); }
    if !changed { return Ok(Outcome::Unchanged); }
    Ok(Outcome::Changed { backup: write_atomic(settings, &v, false)? })
}

#[cfg(test)]
mod tests {
    use super::*;
    const CMD: &str = "/usr/local/bin/colmena-hook";

    fn setup(content: Option<&str>) -> (tempfile::TempDir, PathBuf) {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("settings.json");
        if let Some(c) = content { fs::write(&p, c).unwrap(); }
        (d, p)
    }

    #[test]
    fn preserves_foreign_hooks_and_other_keys_then_roundtrips() {
        let orig = r#"{"model":"opus","hooks":{"Stop":[{"hooks":[{"type":"command","command":"say listo"}]}],"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"./lint.sh"}]}]}}"#;
        let (_d, p) = setup(Some(orig));
        assert!(matches!(install(&p, CMD).unwrap(), Outcome::Changed { backup: Some(_) }));
        assert!(is_installed(&p));
        let v: Value = serde_json::from_str(&fs::read_to_string(&p).unwrap()).unwrap();
        assert_eq!(v["model"], "opus");
        assert_eq!(v["hooks"]["Stop"].as_array().unwrap().len(), 2);
        assert_eq!(v["hooks"]["Stop"][0]["hooks"][0]["command"], "say listo");
        assert_eq!(v["hooks"]["PreToolUse"][0]["matcher"], "Bash");
        assert_eq!(install(&p, CMD).unwrap(), Outcome::Unchanged); // idempotente
        assert!(matches!(uninstall(&p).unwrap(), Outcome::Changed { .. }));
        let after: Value = serde_json::from_str(&fs::read_to_string(&p).unwrap()).unwrap();
        assert_eq!(after, serde_json::from_str::<Value>(orig).unwrap()); // vuelve al original exacto
    }

    #[test]
    fn backup_is_the_users_original_and_never_overwritten() {
        let (_d, p) = setup(Some(r#"{"a":1}"#));
        install(&p, CMD).unwrap();
        install(&p, "/otro/colmena-hook").unwrap(); // cambia el comando: reescribe pero el backup no se pisa
        let b = p.with_extension("json.colmena.backup");
        assert_eq!(fs::read_to_string(b).unwrap(), r#"{"a":1}"#);
    }

    #[test]
    fn aborts_without_touching_bad_files() {
        for bad in ["{not json", r#"{"hooks":[]}"#, r#"{"hooks":{"Stop":{}}}"#, "[1]"] {
            let (_d, p) = setup(Some(bad));
            assert!(install(&p, CMD).is_err(), "{bad}");
            assert_eq!(fs::read_to_string(&p).unwrap(), bad);
        }
    }

    #[test]
    fn creates_missing_file_and_does_not_mistake_lookalikes() {
        let (_d, p) = setup(None);
        install(&p, CMD).unwrap();
        assert!(is_installed(&p));
        assert!(!is_ours("echo colmena-hook")); // solo el ejecutable cuenta
        assert!(is_ours(r#""C:\Program Files\colmena\colmena-hook.exe" --x"#));
        let (_d2, p2) = setup(Some(r#"{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"echo colmena-hook"}]}]}}"#));
        assert!(!is_installed(&p2));
    }
}
