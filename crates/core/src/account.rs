//! Cuentas = una carpeta de configuración de Claude Code (`CLAUDE_CONFIG_DIR`).
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const PALETTE: [&str; 6] = ["#4f9cf9", "#f59e4f", "#7bd88f", "#c78bf2", "#f27b8a", "#e8d44d"];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Account {
    pub id: String,
    pub name: String,
    pub config_dir: PathBuf,
    pub color: String,
}

impl Account {
    pub fn projects_dir(&self) -> PathBuf {
        self.config_dir.join("projects")
    }
}

/// Normaliza una ruta aunque no exista todavía: resuelve symlinks (y el prefijo `\\?\` de Windows)
/// en el ancestro existente más largo y le pega el resto. Sin esto, comparar una ruta que aún no
/// existe contra una ya normalizada falla (p. ej. `/var` vs `/private/var` en macOS).
fn real(p: &Path) -> PathBuf {
    let mut rest: Vec<&std::ffi::OsStr> = Vec::new();
    let mut cur = p;
    loop {
        if let Ok(c) = std::fs::canonicalize(cur) {
            return rest.iter().rev().fold(c, |acc, part| acc.join(part));
        }
        match (cur.parent(), cur.file_name()) {
            (Some(parent), Some(name)) => { rest.push(name); cur = parent; }
            _ => return p.to_path_buf(),
        }
    }
}

/// Cuentas desde `accounts.json`; si no existe, autodetecta `~/.claude` y `~/.claude-*`.
pub fn load_accounts(accounts_file: &Path, home: &Path) -> Vec<Account> {
    if let Ok(text) = std::fs::read_to_string(accounts_file) {
        if let Ok(list) = serde_json::from_str::<Vec<Account>>(&text) {
            return list;
        }
    }
    discover(home)
}

pub fn discover(home: &Path) -> Vec<Account> {
    let mut found: Vec<(String, PathBuf)> = Vec::new();
    if let Ok(rd) = std::fs::read_dir(home) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if let Some(rest) = name.strip_prefix(".claude-") {
                if e.path().is_dir() && !rest.is_empty() {
                    found.push((rest.to_string(), e.path()));
                }
            }
        }
    }
    found.sort();
    let shared = home.join(".claude");
    if shared.is_dir() {
        found.insert(0, ("shared".into(), shared));
    }
    found
        .into_iter()
        .enumerate()
        .map(|(i, (id, dir))| Account {
            name: id.clone(),
            id,
            config_dir: dir,
            color: PALETTE[i % PALETTE.len()].into(),
        })
        .collect()
}

/// Cuenta dueña de un `CLAUDE_CONFIG_DIR`. Sin variable seteada Claude usa `~/.claude`.
pub fn account_for_config_dir<'a>(accounts: &'a [Account], dir: Option<&Path>, home: &Path) -> Option<&'a Account> {
    let target = real(&dir.map(Path::to_path_buf).unwrap_or_else(|| home.join(".claude")));
    accounts.iter().find(|a| real(&a.config_dir) == target)
}

/// Respaldo cuando el hook no tiene la variable: el transcript vive bajo `<config_dir>/projects/`.
pub fn account_for_transcript<'a>(accounts: &'a [Account], transcript: &Path) -> Option<&'a Account> {
    let t = real(transcript);
    accounts.iter().find(|a| t.starts_with(real(&a.config_dir)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> (tempfile::TempDir, Vec<Account>) {
        let d = tempfile::tempdir().unwrap();
        for n in [".claude", ".claude-personal", ".claude-trabajo", ".claude-cliente"] {
            std::fs::create_dir(d.path().join(n)).unwrap();
        }
        std::fs::create_dir(d.path().join(".claude-notaconfig-file-ok")).unwrap();
        let accs = discover(d.path());
        (d, accs)
    }

    #[test]
    fn discovers_shared_and_named() {
        let (_d, a) = setup();
        let ids: Vec<_> = a.iter().map(|x| x.id.as_str()).collect();
        assert_eq!(ids[0], "shared");
        assert!(ids.contains(&"personal") && ids.contains(&"trabajo") && ids.contains(&"cliente"));
    }

    #[test]
    fn config_dir_and_unset_default() {
        let (d, a) = setup();
        let t = d.path().join(".claude-trabajo");
        assert_eq!(account_for_config_dir(&a, Some(&t), d.path()).unwrap().id, "trabajo");
        assert_eq!(account_for_config_dir(&a, None, d.path()).unwrap().id, "shared");
    }

    #[cfg(unix)]
    #[test]
    fn symlinked_shared_resolves_to_target_account() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir(d.path().join(".claude-trabajo")).unwrap();
        std::os::unix::fs::symlink(d.path().join(".claude-trabajo"), d.path().join(".claude")).unwrap();
        let a = vec![Account { id: "trabajo".into(), name: "trabajo".into(), config_dir: d.path().join(".claude-trabajo"), color: "#fff".into() }];
        assert_eq!(account_for_config_dir(&a, None, d.path()).unwrap().id, "trabajo");
    }

    #[test]
    fn nonexistent_paths_normalize_like_existing_ones() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a/b/no-existe.jsonl");
        assert!(real(&p).ends_with("a/b/no-existe.jsonl"));
        assert_eq!(real(&p), real(d.path()).join("a/b/no-existe.jsonl"));
    }

    #[test]
    fn transcript_fallback() {
        let (d, a) = setup();
        let t = d.path().join(".claude-cliente/projects/x/s.jsonl");
        assert_eq!(account_for_transcript(&a, &t).unwrap().id, "cliente");
    }
}
