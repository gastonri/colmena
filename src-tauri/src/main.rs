// En Windows la app de escritorio no debe abrir una consola.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use colmena_core::{account::load_accounts, paths};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

/// Ejecutable empaquetado (`bin/<nombre>[.exe]`) si existe; si no, el que esté junto a este.
fn bundled(app: &tauri::App, name: &str) -> std::path::PathBuf {
    let exe = if cfg!(windows) { format!("{name}.exe") } else { name.to_string() };
    app.path().resource_dir().map(|d| d.join("bin").join(&exe)).ok().filter(|p| p.is_file()).unwrap_or_else(|| exe.into())
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let home = paths::home_dir().ok_or("no se encontró la carpeta personal")?;
            let accounts = load_accounts(&paths::accounts_file(), &home);
            let ui = app.path().resource_dir()?.join("ui-dist");
            let ui_dir = if ui.join("index.html").is_file() { Some(ui) } else { colmena_server::ui_dir() };
            let run = tauri::async_runtime::block_on(colmena_server::start(colmena_server::Config {
                home, accounts,
                claude_bin: std::env::var("COLMENA_CLAUDE_BIN").unwrap_or_else(|_| "claude".into()),
                claude_args: vec![],
                ui_dir,
                port: 0,
                hook_bin: bundled(app, "colmena-hook"),
                statusline_bin: bundled(app, "colmena-statusline"),
            }))?;
            // La ventana carga la oficina desde el servidor local (solo loopback, protegido por token).
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(run.url().parse()?))
                .title("Colmena").inner_size(1360.0, 860.0).min_inner_size(900.0, 560.0).build()?;
            app.manage(run);                                   // mantiene vivo el servidor mientras la app corra
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error al ejecutar Colmena");
}
