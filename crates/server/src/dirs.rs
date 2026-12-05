//! Explorador de carpetas para el formulario de lanzar: lista SOLO nombres de subcarpetas (nunca archivos).
//! Lo protege el mismo token que `/api/launch`.
use serde::Serialize;
use std::path::{Path, PathBuf};

const MAX_ENTRIES: usize = 300;

#[derive(Debug, Serialize, PartialEq)]
pub struct Listing {
    /// Carpeta listada, normalizada.
    pub path: String,
    /// Carpeta superior (`None` en la raíz).
    pub parent: Option<String>,
    pub home: String,
    pub dirs: Vec<String>,
    pub truncated: bool,
}

pub fn home_dir() -> PathBuf {
    std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"))
}

/// `raw` vacío = carpeta personal; `~` y `~/x` se expanden; el resto debe ser absoluto.
/// Las carpetas ocultas (que empiezan con `.`) solo salen si `show_hidden`.
pub fn list_dirs(raw: &str, home: &Path, show_hidden: bool) -> Result<Listing, String> {
    if raw.contains('\0') { return Err("ruta inválida".into()); }
    let raw = raw.trim();
    let p: PathBuf = if raw.is_empty() || raw == "~" { home.to_path_buf() }
        else if let Some(rest) = raw.strip_prefix("~/").or_else(|| raw.strip_prefix("~\\")) { home.join(rest) }
        else { PathBuf::from(raw) };
    if !p.is_absolute() { return Err("la ruta debe ser absoluta".into()); }
    let c = std::fs::canonicalize(&p).map_err(|_| "la carpeta no existe".to_string())?;
    if !c.is_dir() { return Err("la ruta no es una carpeta".into()); }
    let mut dirs: Vec<String> = std::fs::read_dir(&c).map_err(|_| "sin permiso para leer la carpeta".to_string())?
        .flatten()
        .filter(|e| e.path().is_dir())                                   // sigue symlinks; ignora archivos
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| show_hidden || !n.starts_with('.'))
        .collect();
    dirs.sort_by_key(|n| n.to_lowercase());
    let truncated = dirs.len() > MAX_ENTRIES;
    dirs.truncate(MAX_ENTRIES);
    Ok(Listing { path: c.to_string_lossy().into(), parent: c.parent().map(|x| x.to_string_lossy().into()), home: home.to_string_lossy().into(), dirs, truncated })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_only_dirs_sorted_and_hides_dotdirs() {
        let d = tempfile::tempdir().unwrap();
        for n in ["beta", "Alfa", ".oculta"] { std::fs::create_dir(d.path().join(n)).unwrap(); }
        std::fs::write(d.path().join("archivo.txt"), "x").unwrap();
        let l = list_dirs(d.path().to_str().unwrap(), d.path(), false).unwrap();
        assert_eq!(l.dirs, ["Alfa", "beta"]);
        assert_eq!(list_dirs(d.path().to_str().unwrap(), d.path(), true).unwrap().dirs, [".oculta", "Alfa", "beta"]);
        assert!(l.parent.is_some() && !l.truncated);
    }

    #[test]
    fn empty_and_tilde_mean_home_and_bad_paths_error() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir(d.path().join("proy")).unwrap();
        assert_eq!(list_dirs("", d.path(), false).unwrap().dirs, ["proy"]);
        assert_eq!(list_dirs("~", d.path(), false).unwrap().dirs, ["proy"]);
        assert!(list_dirs("~/proy", d.path(), false).unwrap().dirs.is_empty());
        assert!(list_dirs("relativa/x", d.path(), false).is_err());
        assert!(list_dirs("/no/existe/seguro", d.path(), false).is_err());
        assert!(list_dirs("a\0b", d.path(), false).is_err());
        let f = d.path().join("f.txt"); std::fs::write(&f, "x").unwrap();
        assert!(list_dirs(f.to_str().unwrap(), d.path(), false).is_err()); // un archivo no es carpeta
    }
}
