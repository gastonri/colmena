//! Procesos `claude` vivos: sirven para saber qué sesiones siguen abiertas aunque no escriban hace rato y no tengan hooks.
//! Solo se leen el PID, la carpeta de trabajo y `CLAUDE_CONFIG_DIR` de procesos cuyo ejecutable se llama `claude`.
//! Si algo falla devuelve `None` y el servidor se comporta como antes (ventana por antigüedad del transcript).
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq)]
pub struct LiveProc {
    pub cwd: String,
    /// `CLAUDE_CONFIG_DIR` del proceso; `None` = cuenta por defecto.
    pub config_dir: Option<String>,
}

/// Claude Code nombra la carpeta de proyecto como la ruta con todo lo no alfanumérico cambiado por `-`.
pub fn encode_project(cwd: &str) -> String {
    cwd.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect()
}

/// PIDs de la salida de `ps -axo pid=,command=` cuyo ejecutable se llama `claude` (sin `--chrome-native-host`).
pub fn parse_ps(out: &str) -> Vec<u32> {
    out.lines().filter_map(|l| {
        let l = l.trim_start();
        let (pid, cmd) = l.split_once(char::is_whitespace)?;
        let exe = cmd.trim_start().split_whitespace().next()?;
        let name = exe.rsplit(['/', '\\']).next()?;
        (name == "claude" && !cmd.contains("--chrome-native-host")).then(|| pid.parse().ok()).flatten()
    }).collect()
}

/// Salida de `lsof -a -d cwd -Fpn`: líneas `p<pid>` seguidas de `n<ruta>`.
pub fn parse_lsof_cwd(out: &str) -> HashMap<u32, String> {
    let (mut cur, mut m) = (None, HashMap::new());
    for l in out.lines() {
        if let Some(p) = l.strip_prefix('p') { cur = p.parse().ok(); }
        else if let (Some(n), Some(pid)) = (l.strip_prefix('n'), cur) { m.insert(pid, n.to_string()); }
    }
    m
}

/// Valor de `CLAUDE_CONFIG_DIR` dentro de una línea `comando VAR=valor VAR2=valor ...` (como la imprime `ps eww`).
pub fn parse_env_config_dir(line: &str) -> Option<String> {
    let key = "CLAUDE_CONFIG_DIR=";
    let start = line.find(&format!(" {key}")).map(|i| i + 1 + key.len()).or_else(|| line.starts_with(key).then_some(key.len()))?;
    let rest = &line[start..];
    // El valor puede tener espacios: termina donde empieza la siguiente variable (" NOMBRE_EN_MAYUS=").
    let b = rest.as_bytes();
    let mut end = rest.len();
    for i in 0..b.len() {
        if b[i] == b' ' {
            let j = i + 1;
            let k = b[j..].iter().take_while(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || **c == b'_').count();
            if k > 0 && b.get(j + k) == Some(&b'=') { end = i; break; }
        }
    }
    let v = rest[..end].trim();
    (!v.is_empty()).then(|| v.to_string())
}

#[cfg(unix)]
pub fn detect() -> Option<Vec<LiveProc>> {
    use std::process::Command;
    let run = |prog: &str, args: &[&str]| Command::new(prog).args(args).output().ok().map(|o| String::from_utf8_lossy(&o.stdout).into_owned());
    let pids = parse_ps(&run("ps", &["-axo", "pid=,command="])?);
    if pids.is_empty() { return Some(vec![]); }
    let list = pids.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
    let mut cwds = run("lsof", &["-a", "-d", "cwd", "-Fpn", "-p", &list]).map(|o| parse_lsof_cwd(&o)).unwrap_or_default();
    for pid in &pids {                                                    // Linux sin lsof
        if !cwds.contains_key(pid) { if let Ok(p) = std::fs::read_link(format!("/proc/{pid}/cwd")) { cwds.insert(*pid, p.to_string_lossy().into()); } }
    }
    if cwds.is_empty() { return None; }                                   // no pudimos resolver nada: mejor no opinar
    let procs = pids.iter().filter_map(|pid| {
        let cwd = cwds.get(pid)?.clone();
        let env = std::fs::read(format!("/proc/{pid}/environ")).ok()
            .map(|b| String::from_utf8_lossy(&b).replace('\0', " "))
            .or_else(|| run("ps", &["eww", "-p", &pid.to_string(), "-o", "command="]));
        Some(LiveProc { cwd, config_dir: env.and_then(|e| parse_env_config_dir(&e)) })
    }).collect();
    Some(procs)
}

#[cfg(not(unix))]
pub fn detect() -> Option<Vec<LiveProc>> { None }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_dir_encoding() {
        assert_eq!(encode_project("/Users/gaston/prueba-permiso"), "-Users-gaston-prueba-permiso");
        assert_eq!(encode_project("/Users/x/.claude/a_b"), "-Users-x--claude-a-b");
    }

    #[test]
    fn ps_keeps_only_claude_executables() {
        let out = "  101 /Users/g/.local/bin/claude\n  102 /Users/g/.local/bin/claude --chrome-native-host\n  103 claude -p hola\n 104 /usr/bin/claude-code-transcripts x\n 105 /bin/zsh -c claude\n";
        assert_eq!(parse_ps(out), vec![101, 103]);
    }

    #[test]
    fn lsof_and_env_parsing() {
        let m = parse_lsof_cwd("p101\nfcwd\nn/Users/g/work/a b\np103\nfcwd\nn/tmp\n");
        assert_eq!((m[&101].as_str(), m[&103].as_str()), ("/Users/g/work/a b", "/tmp"));
        let l = "/Users/g/.local/bin/claude HOME=/Users/g CLAUDE_CONFIG_DIR=/Users/g/Mi Carpeta/.claude-x TERM=xterm";
        assert_eq!(parse_env_config_dir(l).as_deref(), Some("/Users/g/Mi Carpeta/.claude-x"));
        assert_eq!(parse_env_config_dir("claude HOME=/x").as_deref(), None);
        assert_eq!(parse_env_config_dir("CLAUDE_CONFIG_DIR=/a").as_deref(), Some("/a"));
    }
}
