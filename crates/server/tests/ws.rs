use colmena_core::account::discover;
use colmena_server::{router, App};
use futures_util::StreamExt;
use tokio_tungstenite::{connect_async, tungstenite::client::IntoClientRequest};

async fn start() -> (tempfile::TempDir, u16) {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir(d.path().join(".claude-trabajo")).unwrap();
    let app = App::new("tok".into(), d.path().into(), discover(d.path()));
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = l.local_addr().unwrap().port();
    tokio::spawn(async move { axum::serve(l, router(app)).await.unwrap() });
    (d, port)
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn ws_snapshot_then_live_event_and_auth() {
    let (d, port) = start().await;
    // token malo y Origin ajeno: rechazados
    assert!(connect_async(format!("ws://127.0.0.1:{port}/ws?token=mal")).await.is_err());
    let mut evil = format!("ws://127.0.0.1:{port}/ws?token=tok").into_client_request().unwrap();
    evil.headers_mut().insert("origin", "https://evil.com".parse().unwrap());
    assert!(connect_async(evil).await.is_err());

    let (mut ws, _) = connect_async(format!("ws://127.0.0.1:{port}/ws?token=tok")).await.unwrap();
    let snap: serde_json::Value = serde_json::from_str(ws.next().await.unwrap().unwrap().to_text().unwrap()).unwrap();
    assert_eq!(snap["type"], "snapshot");
    assert_eq!(snap["accounts"][0]["id"], "trabajo");

    let body = serde_json::json!({"config_dir": d.path().join(".claude-trabajo"),
        "payload": {"session_id": "s1", "hook_event_name": "Notification"}});
    let st = std::process::Command::new("curl").args(["-s", "-o", "/dev/null", "-w", "%{http_code}",
        "-H", "authorization: Bearer tok", "-H", "content-type: application/json",
        "-d", &body.to_string(), &format!("http://127.0.0.1:{port}/api/hook")]).output().unwrap();
    assert_eq!(String::from_utf8_lossy(&st.stdout), "204");

    let ev: serde_json::Value = serde_json::from_str(ws.next().await.unwrap().unwrap().to_text().unwrap()).unwrap();
    assert_eq!((ev["type"].as_str(), ev["agent"]["status"].as_str(), ev["agent"]["account_id"].as_str()),
               (Some("agent"), Some("waiting"), Some("trabajo")));
}
