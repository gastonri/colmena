//! Terminales (PTY) donde corre `claude`. El cliente NUNCA elige el comando: solo cuenta y carpeta.
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::{
    collections::VecDeque,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tokio::sync::broadcast;

const BACKLOG_MAX: usize = 256 * 1024;       // lo último que se muestra a quien se conecta tarde
pub const MAX_TERMINALS: usize = 16;

#[derive(Clone, Debug)]
pub enum TermMsg { Out(Vec<u8>), Exit(i32) }

pub struct Terminal {
    pub id: String,
    pub account_id: String,
    pub cwd: PathBuf,
    master: Mutex<Box<dyn MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    child: Mutex<Box<dyn Child + Send + Sync>>,
    tx: broadcast::Sender<TermMsg>,
    backlog: Mutex<VecDeque<u8>>,
    exit: Mutex<Option<i32>>,
}

#[derive(Serialize)]
pub struct TermInfo { pub id: String, pub account_id: String, pub cwd: String, pub alive: bool }

/// Carpeta válida para lanzar: absoluta, existente y directorio. Devuelve la ruta normalizada.
pub fn validate_cwd(raw: &str) -> Result<PathBuf, String> {
    if raw.is_empty() || raw.contains('\0') { return Err("carpeta vacía o inválida".into()); }
    let p = Path::new(raw);
    if !p.is_absolute() { return Err("la carpeta debe ser una ruta absoluta".into()); }
    let c = std::fs::canonicalize(p).map_err(|_| "la carpeta no existe".to_string())?;
    if !c.is_dir() { return Err("la ruta no es una carpeta".into()); }
    Ok(c)
}

impl Terminal {
    pub fn spawn(id: String, account_id: String, bin: &str, args: &[String], cwd: PathBuf, config_dir: &Path, cols: u16, rows: u16) -> Result<Arc<Terminal>, String> {
        let pair = native_pty_system()
            .openpty(PtySize { rows: rows.clamp(5, 200), cols: cols.clamp(20, 400), pixel_width: 0, pixel_height: 0 })
            .map_err(|e| format!("no se pudo abrir el terminal: {e}"))?;
        let mut cmd = CommandBuilder::new(bin);
        cmd.args(args);
        cmd.cwd(&cwd);
        cmd.env("CLAUDE_CONFIG_DIR", config_dir);                       // la cuenta se fija SIEMPRE explícita
        cmd.env("TERM", "xterm-256color");
        let child = pair.slave.spawn_command(cmd).map_err(|e| format!("no se pudo ejecutar `{bin}`: {e}"))?;
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let (tx, _) = broadcast::channel(512);
        let t = Arc::new(Terminal {
            id, account_id, cwd, master: Mutex::new(pair.master), writer: Mutex::new(writer), child: Mutex::new(child),
            tx, backlog: Mutex::new(VecDeque::new()), exit: Mutex::new(None),
        });
        let th = Arc::clone(&t);
        std::thread::spawn(move || {
            let mut buf = [0u8; 8192];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let mut b = th.backlog.lock().unwrap();           // backlog y envío bajo el mismo candado: sin huecos para los que se suscriben
                        b.extend(&buf[..n]);
                        let over = b.len().saturating_sub(BACKLOG_MAX);
                        b.drain(..over);
                        let _ = th.tx.send(TermMsg::Out(buf[..n].to_vec()));
                    }
                }
            }
            let code = th.child.lock().unwrap().wait().map(|s| s.exit_code() as i32).unwrap_or(-1);
            *th.exit.lock().unwrap() = Some(code);
            let _ = th.tx.send(TermMsg::Exit(code));
        });
        Ok(t)
    }

    /// (lo ya impreso, flujo en vivo, código de salida si ya terminó)
    pub fn subscribe(&self) -> (Vec<u8>, broadcast::Receiver<TermMsg>, Option<i32>) {
        let b = self.backlog.lock().unwrap();
        (b.iter().copied().collect(), self.tx.subscribe(), *self.exit.lock().unwrap())
    }
    pub fn write(&self, data: &[u8]) { let mut w = self.writer.lock().unwrap(); let _ = w.write_all(data); let _ = w.flush(); }
    pub fn resize(&self, cols: u16, rows: u16) {
        let _ = self.master.lock().unwrap().resize(PtySize { rows: rows.clamp(5, 200), cols: cols.clamp(20, 400), pixel_width: 0, pixel_height: 0 });
    }
    pub fn kill(&self) { let _ = self.child.lock().unwrap().kill(); }
    pub fn alive(&self) -> bool { self.exit.lock().unwrap().is_none() }
    pub fn info(&self) -> TermInfo { TermInfo { id: self.id.clone(), account_id: self.account_id.clone(), cwd: self.cwd.display().to_string(), alive: self.alive() } }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cwd_must_be_absolute_existing_directory() {
        let d = tempfile::tempdir().unwrap();
        assert!(validate_cwd(d.path().to_str().unwrap()).is_ok());
        for bad in ["", "relativa/ruta", "..", "~", "/no/existe/seguro", "a\0b"] { assert!(validate_cwd(bad).is_err(), "{bad:?}"); }
        let f = d.path().join("archivo"); std::fs::write(&f, "x").unwrap();
        assert!(validate_cwd(f.to_str().unwrap()).is_err());
    }
}
