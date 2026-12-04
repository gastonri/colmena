use colmena_core::{account::load_accounts, paths};
use colmena_server::{router, App};
use std::sync::Arc;

#[tokio::main]
async fn main() {
    let home = paths::home_dir().expect("no HOME");
    let accounts = load_accounts(&paths::accounts_file(), &home);
    for a in &accounts {
        println!("cuenta {:<10} {}", a.id, a.config_dir.display());
    }
    let token = uuid::Uuid::new_v4().simple().to_string();
    let port = std::env::var("COLMENA_PORT").unwrap_or_else(|_| "0".into());
    // Solo loopback: lanzar agentes (fase 5) es ejecución de comandos.
    let listener = tokio::net::TcpListener::bind(format!("127.0.0.1:{port}")).await.expect("bind");
    let port = listener.local_addr().unwrap().port();

    let file = paths::server_file();
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(&file, serde_json::json!({"port": port, "token": token}).to_string()).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    println!("colmena escuchando en 127.0.0.1:{port}");
    let app = Arc::new(App { token, home, accounts, store: Default::default() });
    axum::serve(listener, router(app)).await.unwrap();
}
