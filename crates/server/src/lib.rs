use axum::{
    extract::State,
    http::{header, HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use colmena_core::{
    account::{account_for_config_dir, account_for_transcript, Account},
    event::{Envelope, HookRequest},
    store::{Agent, Store},
};
use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

pub struct App {
    pub token: String,
    pub home: PathBuf,
    pub accounts: Vec<Account>,
    pub store: Mutex<Store>,
}

type Shared = Arc<App>;

fn authorized(app: &App, h: &HeaderMap) -> bool {
    h.get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        == Some(app.token.as_str())
}

async fn hook(State(app): State<Shared>, h: HeaderMap, Json(req): Json<HookRequest>) -> StatusCode {
    if !authorized(&app, &h) {
        return StatusCode::UNAUTHORIZED;
    }
    let by_dir = account_for_config_dir(&app.accounts, req.config_dir.as_deref().map(Path::new), &app.home);
    let by_transcript = req
        .payload
        .transcript_path
        .as_deref()
        .and_then(|t| account_for_transcript(&app.accounts, Path::new(t)));
    let account_id = by_dir.or(by_transcript).map(|a| a.id.clone());
    app.store.lock().unwrap().apply(Envelope { account_id, payload: req.payload });
    StatusCode::NO_CONTENT
}

async fn agents(State(app): State<Shared>, h: HeaderMap) -> Result<Json<Vec<Agent>>, StatusCode> {
    if !authorized(&app, &h) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    Ok(Json(app.store.lock().unwrap().agents()))
}

async fn accounts(State(app): State<Shared>, h: HeaderMap) -> Result<Json<Vec<Account>>, StatusCode> {
    if !authorized(&app, &h) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    Ok(Json(app.accounts.clone()))
}

pub fn router(app: Shared) -> Router {
    Router::new()
        .route("/api/health", get(|| async { "ok" }))
        .route("/api/hook", post(hook))
        .route("/api/agents", get(agents))
        .route("/api/accounts", get(accounts))
        .with_state(app)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{body::Body, http::Request};
    use http_body_util::BodyExt;
    use tower::ServiceExt;

    fn app() -> (tempfile::TempDir, Shared) {
        let d = tempfile::tempdir().unwrap();
        for n in [".claude-personal", ".claude-trabajo"] {
            std::fs::create_dir(d.path().join(n)).unwrap();
        }
        let accounts = colmena_core::account::discover(d.path());
        let app = Arc::new(App { token: "t".into(), home: d.path().into(), accounts, store: Default::default() });
        (d, app)
    }

    fn post_hook(dir: &Path, sid: &str, ev: &str, tok: &str) -> Request<Body> {
        let body = serde_json::json!({
            "config_dir": dir.join(".claude-trabajo"),
            "payload": {"session_id": sid, "hook_event_name": ev, "cwd": "/p", "tool_name": "Edit"}
        });
        Request::post("/api/hook")
            .header("authorization", format!("Bearer {tok}"))
            .header("content-type", "application/json")
            .body(Body::from(body.to_string()))
            .unwrap()
    }

    #[tokio::test]
    async fn rejects_bad_token_and_tags_account() {
        let (d, a) = app();
        let r = router(a.clone());
        assert_eq!(r.clone().oneshot(post_hook(d.path(), "s1", "SessionStart", "mal")).await.unwrap().status(), 401);
        assert_eq!(r.clone().oneshot(post_hook(d.path(), "s1", "PreToolUse", "t")).await.unwrap().status(), 204);
        let res = r
            .oneshot(Request::get("/api/agents").header("authorization", "Bearer t").body(Body::empty()).unwrap())
            .await
            .unwrap();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let v: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(v[0]["account_id"], "trabajo");
        assert_eq!(v[0]["status"], "working");
    }
}
