//! Hook de Claude Code: lee el evento por stdin y lo reenvía a Colmena.
//! Nunca debe estorbar a Claude: ante cualquier fallo sale en silencio con código 0.
use colmena_core::{event::HookRequest, paths};
use std::{io::Read, time::Duration};

fn run() -> Option<()> {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).ok()?;
    let payload = serde_json::from_str(&input).ok()?;
    let req = HookRequest { config_dir: std::env::var("CLAUDE_CONFIG_DIR").ok(), payload };

    let srv: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(paths::server_file()).ok()?).ok()?;
    let url = format!("http://127.0.0.1:{}/api/hook", srv["port"].as_u64()?);
    ureq::post(&url)
        .timeout(Duration::from_millis(800))
        .set("Authorization", &format!("Bearer {}", srv["token"].as_str()?))
        .send_json(serde_json::to_value(&req).ok()?)
        .ok()?;
    Some(())
}

fn main() {
    let _ = run();
}
