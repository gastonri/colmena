//! Dónde vive el estado de Colmena. `COLMENA_HOME` permite aislar pruebas.
use std::path::PathBuf;

pub fn home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

pub fn colmena_home() -> PathBuf {
    if let Some(p) = std::env::var_os("COLMENA_HOME") {
        return PathBuf::from(p);
    }
    home_dir().unwrap_or_default().join(".colmena")
}

/// Archivo que el servidor escribe al arrancar y los hooks leen: puerto + token.
pub fn server_file() -> PathBuf {
    colmena_home().join("server.json")
}

pub fn accounts_file() -> PathBuf {
    colmena_home().join("accounts.json")
}
