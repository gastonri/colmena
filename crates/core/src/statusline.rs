//! Envolver/desenvolver el `statusLine` del `settings.json` de UNA cuenta, sin perder el del usuario.
//! Instalado: `"<bin>" --wrap <base64url(comando original)>`. Sin línea de estado previa: `"<bin>"` a secas.
use crate::installer::{err, read, write_atomic, Outcome, R};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use serde_json::{json, Value};
use std::path::Path;

const MARKER: &str = "colmena-statusline";
pub const WRAP_FLAG: &str = "--wrap";

fn first_token(cmd: &str) -> &str {
    let cmd = cmd.trim_start();
    match cmd.strip_prefix('"') { Some(r) => r.split('"').next().unwrap_or(""), None => cmd.split(' ').next().unwrap_or("") }
}
pub fn is_ours(cmd: &str) -> bool {
    let base = first_token(cmd).rsplit(['/', '\\']).next().unwrap_or("");
    base.strip_suffix(".exe").unwrap_or(base) == MARKER
}
/// El comando envuelto, decodificado. `Ok(None)`: es nuestro pero sin nada envuelto. `Err`: editado a mano.
pub fn wrapped_of(cmd: &str) -> Result<Option<String>, ()> {
    let Some(at) = cmd.find(&format!(" {WRAP_FLAG} ")) else {
        return if cmd.contains(WRAP_FLAG) { Err(()) } else { Ok(None) };   // "--wrap" sin argumento: editado a mano
    };
    let enc = cmd[at + WRAP_FLAG.len() + 2..].trim();
    if enc.is_empty() || enc.contains(' ') { return Err(()); }       // algo agregado a mano después del envoltorio
    String::from_utf8(B64.decode(enc).map_err(|_| ())?).map(Some).map_err(|_| ())
}
pub fn make_command(bin: &str, wrapped: Option<&str>) -> String {
    match wrapped { Some(w) => format!("\"{bin}\" {WRAP_FLAG} {}", B64.encode(w)), None => format!("\"{bin}\"") }
}

pub fn is_installed(settings: &Path) -> bool {
    read(settings).ok().and_then(|v| v["statusLine"]["command"].as_str().map(is_ours)).unwrap_or(false)
}

pub fn install(settings: &Path, bin: &str) -> R<Outcome> {
    let mut v = read(settings)?;
    if !v.is_object() { return err("settings.json no es un objeto; no se toca"); }
    let current = v.get("statusLine").cloned();
    let wrapped = match &current {
        None | Some(Value::Null) => None,
        Some(sl) => {
            let Some(cmd) = sl.get("command").and_then(Value::as_str).filter(|_| sl["type"] == "command") else {
                return err("`statusLine` no es de tipo command; no se envuelve (arreglalo o quitalo)");
            };
            if is_ours(cmd) {
                match wrapped_of(cmd) { Ok(w) => w, Err(()) => return err("el statusLine de Colmena fue editado a mano; no se puede restaurar el original: arreglalo o quitalo") }
            } else { Some(cmd.to_owned()) }
        }
    };
    let mut line = current.filter(Value::is_object).unwrap_or_else(|| json!({}));   // conserva `padding` y otros campos
    line["type"] = json!("command");
    line["command"] = json!(make_command(bin, wrapped.as_deref()));
    if v.get("statusLine") == Some(&line) { return Ok(Outcome::Unchanged); }
    v["statusLine"] = line;
    Ok(Outcome::Changed { backup: write_atomic(settings, &v, true)? })
}

pub fn uninstall(settings: &Path) -> R<Outcome> {
    if !settings.exists() { return Ok(Outcome::Unchanged); }
    let mut v = read(settings)?;
    let Some(cmd) = v["statusLine"]["command"].as_str().map(str::to_owned).filter(|c| is_ours(c)) else { return Ok(Outcome::Unchanged) };
    match wrapped_of(&cmd) {
        Err(()) => return err("el statusLine de Colmena fue editado a mano; no se puede restaurar el original: arreglalo o quitalo"),
        Ok(Some(orig)) => v["statusLine"]["command"] = json!(orig),
        Ok(None) => { v.as_object_mut().unwrap().remove("statusLine"); }
    }
    Ok(Outcome::Changed { backup: write_atomic(settings, &v, false)? })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    const BIN: &str = "/opt/colmena/colmena-statusline";
    fn setup(c: &str) -> (tempfile::TempDir, std::path::PathBuf) {
        let d = tempfile::tempdir().unwrap(); let p = d.path().join("settings.json"); fs::write(&p, c).unwrap(); (d, p)
    }
    fn json_of(p: &Path) -> Value { serde_json::from_str(&fs::read_to_string(p).unwrap()).unwrap() }

    #[test]
    fn wraps_user_line_and_restores_it_exactly() {
        let orig = r#"{"model":"opus","statusLine":{"type":"command","command":"echo 'hola' | tr a-z A-Z && ~/mi-script.sh \"x\"","padding":2}}"#;
        let (_d, p) = setup(orig);
        assert!(matches!(install(&p, BIN).unwrap(), Outcome::Changed { backup: Some(_) }));
        let v = json_of(&p);
        assert!(is_ours(v["statusLine"]["command"].as_str().unwrap()));
        assert_eq!(v["statusLine"]["padding"], 2);                          // conserva campos ajenos
        assert_eq!(v["model"], "opus");
        assert!(is_installed(&p));
        assert_eq!(install(&p, BIN).unwrap(), Outcome::Unchanged);          // idempotente
        uninstall(&p).unwrap();
        assert_eq!(json_of(&p), serde_json::from_str::<Value>(orig).unwrap());   // el comando vuelve idéntico, con comillas y pipes
    }
    #[test]
    fn without_user_line_installs_bare_and_uninstall_removes_key() {
        let (_d, p) = setup(r#"{"a":1}"#);
        install(&p, BIN).unwrap();
        assert_eq!(wrapped_of(json_of(&p)["statusLine"]["command"].as_str().unwrap()), Ok(None));
        uninstall(&p).unwrap();
        assert_eq!(json_of(&p), json!({"a":1}));
    }
    #[test]
    fn reinstall_with_new_binary_path_keeps_original() {
        let (_d, p) = setup(r#"{"statusLine":{"type":"command","command":"mi-linea"}}"#);
        install(&p, BIN).unwrap(); install(&p, "/otra/ruta/colmena-statusline").unwrap();
        uninstall(&p).unwrap();
        assert_eq!(json_of(&p)["statusLine"]["command"], "mi-linea");       // no se envuelve a sí mismo en cadena
    }
    #[test]
    fn refuses_odd_shapes_and_hand_edits_without_touching() {
        for bad in [r#"{"statusLine":"texto"}"#, r#"{"statusLine":{"type":"static","command":"x"}}"#, "{rota", "[1]"] {
            let (_d, p) = setup(bad); assert!(install(&p, BIN).is_err(), "{bad}"); assert_eq!(fs::read_to_string(&p).unwrap(), bad);
        }
        let edited = r#"{"statusLine":{"type":"command","command":"\"/x/colmena-statusline\" --wrap !!!basura!!!"}}"#;
        let (_d, p) = setup(edited);
        assert!(install(&p, BIN).is_err() && uninstall(&p).is_err());
        assert_eq!(fs::read_to_string(&p).unwrap(), edited);
    }
    #[test]
    fn a_line_the_user_replaced_afterwards_is_theirs() {
        let (_d, p) = setup(r#"{"statusLine":{"type":"command","command":"otra-cosa"}}"#);
        assert_eq!(uninstall(&p).unwrap(), Outcome::Unchanged);
        assert_eq!(json_of(&p)["statusLine"]["command"], "otra-cosa");
    }
    #[test]
    fn identity_matches_executable_only_including_windows() {
        assert!(is_ours(r#""C:\Program Files\c\colmena-statusline.exe" --wrap abc"#));
        assert!(!is_ours("echo colmena-statusline")); assert!(!is_ours("mi-colmena-statusline"));
    }
}
