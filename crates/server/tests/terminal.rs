#![cfg(unix)]
use colmena_core::account::discover;
use colmena_server::{router_with_ui, App};
use futures_util::{SinkExt, StreamExt};
use tokio_tungstenite::{connect_async, tungstenite::Message};

struct Env { _d: tempfile::TempDir, port: u16, proj: std::path::PathBuf, cfg: std::path::PathBuf }

async fn start(script: &str) -> Env {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir(d.path().join(".claude-trabajo")).unwrap();
    let proj = d.path().join("proyecto"); std::fs::create_dir(&proj).unwrap();
    let app = App::with_claude("tok".into(), d.path().into(), discover(d.path()), "sh".into(), vec!["-c".into(), script.into()]);
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = l.local_addr().unwrap().port();
    tokio::spawn(async move { axum::serve(l, router_with_ui(app, None)).await.unwrap() });
    // La ruta de la cuenta se pasa tal cual está configurada (sin normalizar): en macOS /var != /private/var.
    let cfg = d.path().join(".claude-trabajo");
    Env { _d: d, port, proj, cfg }
}

fn curl(method: &str, url: String, token: Option<&str>, body: Option<String>) -> (u16, String) {
    let mut c = std::process::Command::new("curl");
    c.args(["-s", "-w", "\n%{http_code}", "-X", method, "-H", "content-type: application/json"]);
    if let Some(t) = token { c.args(["-H", &format!("authorization: Bearer {t}")]); }
    if let Some(b) = body { c.args(["-d", &b]); }
    let o = c.arg(url).output().unwrap();
    let s = String::from_utf8_lossy(&o.stdout).to_string();
    let (b, code) = s.rsplit_once('\n').unwrap();
    (code.trim().parse().unwrap(), b.to_string())
}
async fn http(method: &'static str, url: String, token: Option<&'static str>, body: Option<String>) -> (u16, String) {
    tokio::task::spawn_blocking(move || curl(method, url, token, body)).await.unwrap()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn launch_rejects_everything_unsafe() {
    let e = start("sleep 5").await;
    let url = format!("http://127.0.0.1:{}/api/launch", e.port);
    let ok = |acc: &str, cwd: &str| serde_json::json!({"account_id": acc, "cwd": cwd}).to_string();
    let proj = e.proj.to_str().unwrap();
    assert_eq!(http("POST", url.clone(), None, Some(ok("trabajo", proj))).await.0, 401);              // sin token
    assert_eq!(http("POST", url.clone(), Some("mal"), Some(ok("trabajo", proj))).await.0, 401);
    assert_eq!(http("POST", url.clone(), Some("tok"), Some(ok("inventada", proj))).await.0, 400);     // cuenta desconocida
    assert_eq!(http("POST", url.clone(), Some("tok"), Some(ok("trabajo", "relativa"))).await.0, 400);
    assert_eq!(http("POST", url.clone(), Some("tok"), Some(ok("trabajo", "/no/existe/xyz"))).await.0, 400);
    assert_eq!(http("POST", url.clone(), Some("tok"), Some(r#"{"cwd":"/tmp"}"#.into())).await.0, 422);   // sin cuenta: ni se intenta
    // el cliente no puede elegir el comando: campos extra se ignoran, el binario es el configurado
    let (c, b) = http("POST", url, Some("tok"), Some(serde_json::json!({"account_id":"trabajo","cwd":proj,"bin":"/bin/rm","args":["-rf","/"]}).to_string())).await;
    assert_eq!(c, 201, "{b}");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn terminal_io_account_env_and_cwd() {
    let e = start(r#"printf 'hola\n'; echo "cfg=$CLAUDE_CONFIG_DIR"; echo "cwd=$(pwd)"; read x; echo "got:$x""#).await;
    let (code, body) = http("POST", format!("http://127.0.0.1:{}/api/launch", e.port), Some("tok"),
        Some(serde_json::json!({"account_id":"trabajo","cwd":e.proj}).to_string())).await;
    assert_eq!(code, 201, "{body}");
    let id = serde_json::from_str::<serde_json::Value>(&body).unwrap()["id"].as_str().unwrap().to_string();

    // sin token o con Origin ajeno: no se entra al terminal
    assert!(connect_async(format!("ws://127.0.0.1:{}/term/{id}?token=mal", e.port)).await.is_err());
    let (mut ws, _) = connect_async(format!("ws://127.0.0.1:{}/term/{id}?token=tok", e.port)).await.unwrap();
    ws.send(Message::Binary(b"mundo\n".to_vec().into())).await.unwrap();
    let mut out = String::new(); let mut exit = None;
    let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(10);
    while exit.is_none() && tokio::time::Instant::now() < deadline {
        match tokio::time::timeout(std::time::Duration::from_secs(10), ws.next()).await {
            Ok(Some(Ok(Message::Binary(b)))) => out.push_str(&String::from_utf8_lossy(&b)),
            Ok(Some(Ok(Message::Text(t)))) => exit = serde_json::from_str::<serde_json::Value>(&t).unwrap()["exit"].as_i64(),
            _ => break,
        }
    }
    assert!(out.contains("hola"), "{out}");
    assert!(out.contains(&format!("cfg={}", e.cfg.display())), "la cuenta debe quedar fijada: {out}");
    assert!(out.contains(&format!("cwd={}", std::fs::canonicalize(&e.proj).unwrap().display())), "{out}");
    assert!(out.contains("got:mundo"), "la entrada llega al proceso: {out}");
    assert_eq!(exit, Some(0));

    // quien se conecta tarde recibe lo ya impreso y el código de salida
    let (mut late, _) = connect_async(format!("ws://127.0.0.1:{}/term/{id}?token=tok", e.port)).await.unwrap();
    let mut seen = String::new();
    while let Some(Ok(m)) = late.next().await { match m { Message::Binary(b) => seen.push_str(&String::from_utf8_lossy(&b)), Message::Text(_) => break, _ => {} } }
    assert!(seen.contains("got:mundo"), "{seen}");

    let list = http("GET", format!("http://127.0.0.1:{}/api/terminals", e.port), Some("tok"), None).await.1;
    assert!(list.contains("\"alive\":false") && list.contains("trabajo"), "{list}");
    assert_eq!(http("DELETE", format!("http://127.0.0.1:{}/api/terminals/{id}", e.port), Some("tok"), None).await.0, 204);
    assert_eq!(http("DELETE", format!("http://127.0.0.1:{}/api/terminals/{id}", e.port), Some("tok"), None).await.0, 404);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn kill_stops_a_running_process() {
    let e = start("sleep 60").await;
    let (_, body) = http("POST", format!("http://127.0.0.1:{}/api/launch", e.port), Some("tok"), Some(serde_json::json!({"account_id":"trabajo","cwd":e.proj}).to_string())).await;
    let id = serde_json::from_str::<serde_json::Value>(&body).unwrap()["id"].as_str().unwrap().to_string();
    let (mut ws, _) = connect_async(format!("ws://127.0.0.1:{}/term/{id}?token=tok", e.port)).await.unwrap();
    assert_eq!(http("DELETE", format!("http://127.0.0.1:{}/api/terminals/{id}", e.port), Some("tok"), None).await.0, 204);
    let got_exit = tokio::time::timeout(std::time::Duration::from_secs(10), async { while let Some(Ok(m)) = ws.next().await { if matches!(m, Message::Text(_)) { return true; } } false }).await;
    assert_eq!(got_exit, Ok(true), "el cliente debe enterarse de que el proceso terminó");
}
