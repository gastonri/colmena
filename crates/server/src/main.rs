use colmena_core::{account::{load_accounts, Account}, installer, paths, statusline};
use std::{io::Write, path::PathBuf};

const USAGE: &str = "uso: colmena-server [serve | status | install-hooks | uninstall-hooks | install-statusline | uninstall-statusline] [--account ID] [--yes] [--dry-run]";

fn sibling(name: &str) -> PathBuf {
    let exe = if cfg!(windows) { format!("{name}.exe") } else { name.to_string() };
    std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join(&exe))).unwrap_or_else(|| exe.into())
}

fn selected<'a>(all: &'a [Account], args: &[String]) -> Vec<&'a Account> {
    match args.iter().position(|a| a == "--account").and_then(|i| args.get(i + 1)) {
        Some(id) => all.iter().filter(|a| &a.id == id).collect(),
        None => all.iter().collect(),
    }
}

fn confirm(args: &[String], what: &str) -> bool {
    if args.iter().any(|a| a == "--yes") { return true; }
    print!("{what}\n¿Continuar? [s/N] ");
    std::io::stdout().flush().ok();
    let mut l = String::new();
    std::io::stdin().read_line(&mut l).ok();
    matches!(l.trim().to_lowercase().as_str(), "s" | "si" | "sí" | "y" | "yes")
}

fn manage(cmd: &str, args: &[String], accounts: &[Account]) -> i32 {
    let targets = selected(accounts, args);
    if targets.is_empty() { eprintln!("ninguna cuenta coincide"); return 1; }
    let install = cmd.starts_with("install");
    let sl = cmd.ends_with("statusline");
    let hook = sibling(if sl { "colmena-statusline" } else { "colmena-hook" });
    let hook_cmd = format!("\"{}\"", hook.display());
    if install && !hook.exists() { eprintln!("no encuentro {} (compilá todo el workspace)", hook.display()); return 1; }
    let installed = |s: &std::path::Path| if sl { statusline::is_installed(s) } else { installer::is_installed(s) };

    let mut plan = String::new();
    for a in &targets {
        let s = a.config_dir.join("settings.json");
        plan += &format!("  [{}] {}  ({})\n", a.id, s.display(), if installed(&s) { "ya instalado" } else { "sin Colmena" });
    }
    let verb = match (install, sl) {
        (true, false) => "AGREGAR hooks de Colmena (se reenvían eventos a localhost; backup en settings.json.colmena.backup) en",
        (false, false) => "QUITAR los hooks de Colmena de",
        (true, true) => "ENVOLVER tu statusLine con el de Colmena (tu línea sigue igual; solo se reportan límites de uso y contexto a localhost; backup en settings.json.colmena.backup) en",
        (false, true) => "RESTAURAR tu statusLine original en",
    };
    println!("Se va a {verb}:\n{plan}");
    if args.iter().any(|a| a == "--dry-run") { return 0; }
    if !confirm(args, "") { println!("cancelado, no se tocó nada"); return 0; }

    let mut code = 0;
    for a in targets {
        let s = a.config_dir.join("settings.json");
        let bin = hook.display().to_string();
        let r = match (install, sl) {
            (true, false) => installer::install(&s, &hook_cmd), (false, false) => installer::uninstall(&s),
            (true, true) => statusline::install(&s, &bin), (false, true) => statusline::uninstall(&s),
        };
        match r {
            Ok(installer::Outcome::Changed { backup }) => println!("[{}] listo{}", a.id, backup.map(|b| format!(" (backup: {})", b.display())).unwrap_or_default()),
            Ok(installer::Outcome::Unchanged) => println!("[{}] sin cambios", a.id),
            Err(e) => { eprintln!("[{}] ERROR: {e}", a.id); code = 1; }
        }
    }
    code
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let cmd = args.first().map(String::as_str).filter(|c| !c.starts_with("--")).unwrap_or("serve");
    let home = paths::home_dir().expect("no HOME");
    let accounts = load_accounts(&paths::accounts_file(), &home);

    match cmd {
        "install-hooks" | "uninstall-hooks" | "install-statusline" | "uninstall-statusline" => std::process::exit(manage(cmd, &args, &accounts)),
        "status" => {
            for a in &accounts {
                let installed = installer::is_installed(&a.config_dir.join("settings.json"));
                let sl = statusline::is_installed(&a.config_dir.join("settings.json"));
                println!("{:<10} hooks:{:<3} uso:{:<3} {}", a.id, if installed { "sí" } else { "no" }, if sl { "sí" } else { "no" }, a.config_dir.display());
            }
            return;
        }
        "serve" => {}
        _ => { eprintln!("{USAGE}"); std::process::exit(2); }
    }

    for a in &accounts { println!("cuenta {:<10} {}", a.id, a.config_dir.display()); }
    let port: u16 = std::env::var("COLMENA_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(0);
    let bin = std::env::var("COLMENA_CLAUDE_BIN").unwrap_or_else(|_| "claude".into());
    let args: Vec<String> = std::env::var("COLMENA_CLAUDE_ARGS").map(|a| a.split_whitespace().map(String::from).collect()).unwrap_or_default();
    let ui_dir = colmena_server::ui_dir();
    let run = colmena_server::start(colmena_server::Config { home, accounts, claude_bin: bin, claude_args: args, ui_dir: ui_dir.clone(), port,
        hook_bin: colmena_server::sibling_bin("colmena-hook"), statusline_bin: colmena_server::sibling_bin("colmena-statusline") })
        .await.expect("no se pudo arrancar el servidor");
    println!("colmena escuchando en 127.0.0.1:{}", run.port);
    if ui_dir.is_some() { println!("oficina: {}", run.url()); }   // el token va en la URL: tratarla como secreto
    else { println!("(sin UI: compilá `ui/` con `npm run build` o fijá COLMENA_UI_DIR)"); }
    std::future::pending::<()>().await;
}
