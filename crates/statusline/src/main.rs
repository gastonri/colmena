//! Línea de estado de Claude Code. Dos tareas, y la primera siempre gana:
//! 1. Ejecutar la línea de estado ORIGINAL del usuario (lo que va tras `--wrap`) con la misma entrada,
//!    y devolver su salida y su código de salida sin tocarlos. Sin nada envuelto, no imprime nada.
//! 2. Reportar a Colmena SOLO límites del plan y contexto (ver `colmena_core::usage`). Con un tope de
//!    tiempo corto: un servidor caído o lento nunca demora la barra de estado.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use colmena_core::{paths, usage::parse_statusline};
use std::{io::{Read, Write}, process::{Command, Stdio}, time::Duration};

fn wrapped(args: &[String]) -> Option<String> {
    let at = args.iter().position(|a| a == colmena_core::statusline::WRAP_FLAG)?;
    let s = String::from_utf8(B64.decode(args.get(at + 1)?).ok()?).ok()?;
    (!s.trim().is_empty()).then_some(s)
}

fn report(input: &str) {
    let Some(r) = parse_statusline(input, std::env::var("CLAUDE_CONFIG_DIR").ok()) else { return };
    let Ok(text) = std::fs::read_to_string(paths::server_file()) else { return };
    let Ok(srv) = serde_json::from_str::<serde_json::Value>(&text) else { return };
    let (Some(port), Some(tok)) = (srv["port"].as_u64(), srv["token"].as_str()) else { return };
    let _ = ureq::post(&format!("http://127.0.0.1:{port}/api/usage")).timeout(Duration::from_millis(1000))
        .set("Authorization", &format!("Bearer {tok}")).send_json(serde_json::to_value(&r).unwrap_or_default());
}

fn run_wrapped(cmd: &str, input: &str) -> i32 {
    let (sh, flag) = if cfg!(windows) { ("cmd", "/C") } else { ("sh", "-c") };
    let Ok(mut child) = Command::new(sh).args([flag, cmd]).stdin(Stdio::piped()).stdout(Stdio::inherit()).stderr(Stdio::inherit()).spawn() else { return 1 };
    if let Some(mut si) = child.stdin.take() { let _ = si.write_all(input.as_bytes()); }   // si no lee su entrada, no es un error
    child.wait().ok().and_then(|s| s.code()).unwrap_or(1)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut input = String::new();
    let _ = std::io::stdin().read_to_string(&mut input);
    let inp = input.clone();
    let reporter = std::thread::spawn(move || report(&inp));      // en paralelo con la línea del usuario
    let code = wrapped(&args).map(|c| run_wrapped(&c, &input)).unwrap_or(0);
    let _ = reporter.join();
    std::process::exit(code);
}
