pub mod dirs;
pub mod live;
pub mod terminal;

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path as UrlPath, Query, State,
    },
    http::{header, HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use colmena_core::{
    installer, statusline,
    account::{account_for_config_dir, account_for_transcript, Account},
    event::{Envelope, HookRequest},
    store::{Agent, Store},
    usage::{UsageReport, UsageStore},
};
use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::sync::broadcast;

/// Ejecutable hermano del actual (`<nombre>[.exe]`): ahí compila y se instala el hook.
pub fn sibling_bin(name: &str) -> PathBuf {
    let exe = if cfg!(windows) { format!("{name}.exe") } else { name.to_string() };
    std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join(&exe))).unwrap_or_else(|| exe.into())
}

pub struct App {
    pub token: String,
    pub home: PathBuf,
    pub accounts: Vec<Account>,
    pub store: Mutex<Store>,
    pub usage: Mutex<UsageStore>,
    pub terminals: Mutex<std::collections::HashMap<String, Arc<terminal::Terminal>>>,
    /// Qué se ejecuta al lanzar un agente (`COLMENA_CLAUDE_BIN`/`COLMENA_CLAUDE_ARGS`, solo desde el entorno del servidor, nunca del cliente).
    pub claude_bin: String,
    pub claude_args: Vec<String>,
    pub hook_bin: PathBuf,
    pub statusline_bin: PathBuf,
    tx: broadcast::Sender<String>,
    /// Procesos `claude` vivos, consultados como mucho cada `LIVE_EVERY` (ejecuta `ps` y `lsof`).
    live: Mutex<LiveCache>,
}

const LIVE_EVERY: Duration = Duration::from_secs(10);
#[derive(Default)]
struct LiveCache { at: Option<std::time::Instant>, procs: Option<Vec<live::LiveProc>>, pinned: bool }

impl App {
    pub fn new(token: String, home: PathBuf, accounts: Vec<Account>) -> Shared { Self::with_claude(token, home, accounts, "claude".into(), vec![]) }
    pub fn with_claude(token: String, home: PathBuf, accounts: Vec<Account>, claude_bin: String, claude_args: Vec<String>) -> Shared {
        Self::build(token, home, accounts, claude_bin, claude_args, sibling_bin("colmena-hook"), sibling_bin("colmena-statusline"))
    }
    pub fn build(token: String, home: PathBuf, accounts: Vec<Account>, claude_bin: String, claude_args: Vec<String>, hook_bin: PathBuf, statusline_bin: PathBuf) -> Shared {
        Arc::new(App { token, home, accounts, store: Default::default(), usage: Default::default(), terminals: Default::default(),
            claude_bin, claude_args, hook_bin, statusline_bin, tx: broadcast::channel(256).0, live: Default::default() })
    }
    /// Procesos `claude` vivos (`None` si no se pudo saber). En pruebas se fija con `pin_live`.
    fn live_procs(&self) -> Option<Vec<live::LiveProc>> {
        let mut c = self.live.lock().unwrap();
        if !c.pinned && c.at.map_or(true, |t| t.elapsed() >= LIVE_EVERY) {
            c.procs = live::detect();
            c.at = Some(std::time::Instant::now());
        }
        c.procs.clone()
    }
    #[cfg(test)]
    fn pin_live(&self, procs: Option<Vec<live::LiveProc>>) { *self.live.lock().unwrap() = LiveCache { at: None, procs, pinned: true }; }
    fn account_of(&self, config_dir: Option<&str>) -> Option<String> {
        account_for_config_dir(&self.accounts, config_dir.map(Path::new), &self.home).map(|a| a.id.clone())
    }
    fn usage_json(&self) -> serde_json::Value {
        let u = self.usage.lock().unwrap();
        serde_json::json!({"limits": u.limits(), "context": u.context()})
    }
    fn publish(&self, a: &Agent) {
        // Sin suscriptores `send` devuelve Err: es normal, se ignora.
        let _ = self.tx.send(serde_json::json!({"type": "agent", "agent": a}).to_string());
    }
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
    log_event(&req);
    let by_dir = account_for_config_dir(&app.accounts, req.config_dir.as_deref().map(Path::new), &app.home);
    let by_transcript = req
        .payload
        .transcript_path
        .as_deref()
        .and_then(|t| account_for_transcript(&app.accounts, Path::new(t)));
    let account_id = by_dir.or(by_transcript).map(|a| a.id.clone());
    let agent = app.store.lock().unwrap().apply(Envelope { account_id, payload: req.payload });
    app.publish(&agent);
    StatusCode::NO_CONTENT
}

/// Diagnóstico opcional: `COLMENA_LOG_EVENTS=/ruta/eventos.jsonl` guarda cada request crudo
/// (incluye prompts y rutas: usar solo para depurar y borrar después).
fn log_event(req: &HookRequest) {
    let Some(path) = std::env::var_os("COLMENA_LOG_EVENTS") else { return };
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "{}", serde_json::to_string(req).unwrap_or_default());
    }
}

async fn usage(State(app): State<Shared>, h: HeaderMap, Json(r): Json<UsageReport>) -> StatusCode {
    if !authorized(&app, &h) { return StatusCode::UNAUTHORIZED; }
    let acc = app.account_of(r.config_dir.as_deref());
    app.usage.lock().unwrap().apply(acc.as_deref(), &r);
    let _ = app.tx.send(serde_json::json!({"type": "usage", "usage": app.usage_json()}).to_string());
    StatusCode::NO_CONTENT
}

#[derive(serde::Serialize)]
struct SetupRow { id: String, name: String, config_dir: String, hooks: bool, usage: bool }

async fn setup_get(State(app): State<Shared>, h: HeaderMap) -> Result<Json<Vec<SetupRow>>, StatusCode> {
    if !authorized(&app, &h) { return Err(StatusCode::UNAUTHORIZED); }
    Ok(Json(app.accounts.iter().map(|a| { let s = a.config_dir.join("settings.json");
        SetupRow { id: a.id.clone(), name: a.name.clone(), config_dir: a.config_dir.display().to_string(), hooks: installer::is_installed(&s), usage: statusline::is_installed(&s) } }).collect()))
}

#[derive(serde::Deserialize)]
struct SetupReq { account_id: String, what: String, action: String }

/// Instala/quita hooks o el puente de uso en UNA cuenta. El consentimiento lo pide la UI antes de llamar acá;
/// el instalador es el mismo del CLI: backup único, no toca hooks ajenos, aborta ante un settings.json que no entiende.
async fn setup_post(State(app): State<Shared>, h: HeaderMap, Json(r): Json<SetupReq>) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    if !authorized(&app, &h) { return Err((StatusCode::UNAUTHORIZED, "sin token".into())); }
    let acc = app.accounts.iter().find(|a| a.id == r.account_id).ok_or((StatusCode::BAD_REQUEST, "cuenta desconocida".to_string()))?;
    let settings = acc.config_dir.join("settings.json");
    let (install, usage) = match (r.action.as_str(), r.what.as_str()) {
        ("install", "hooks") => (true, false), ("uninstall", "hooks") => (false, false),
        ("install", "usage") => (true, true), ("uninstall", "usage") => (false, true),
        _ => return Err((StatusCode::BAD_REQUEST, "acción inválida".into())),
    };
    let bin = if usage { &app.statusline_bin } else { &app.hook_bin };
    if install && !bin.is_file() { return Err((StatusCode::INTERNAL_SERVER_ERROR, format!("no encuentro {}", bin.display()))); }
    let res = match (install, usage) {
        (true, false) => installer::install(&settings, &format!("\"{}\"", bin.display())),
        (false, false) => installer::uninstall(&settings),
        (true, true) => statusline::install(&settings, &bin.display().to_string()),
        (false, true) => statusline::uninstall(&settings),
    };
    match res {
        Ok(installer::Outcome::Changed { backup }) => Ok(Json(serde_json::json!({"result": "changed", "backup": backup}))),
        Ok(installer::Outcome::Unchanged) => Ok(Json(serde_json::json!({"result": "unchanged"}))),
        Err(e) => Err((StatusCode::CONFLICT, e.to_string())),
    }
}

#[derive(serde::Deserialize)]
struct DirsQuery { #[serde(default)] path: String, #[serde(default)] hidden: bool }

/// Subcarpetas de una ruta, para el autocompletado del formulario de lanzar.
async fn dirs_list(State(app): State<Shared>, h: HeaderMap, axum::extract::Query(q): axum::extract::Query<DirsQuery>) -> Result<Json<dirs::Listing>, (StatusCode, String)> {
    if !authorized(&app, &h) { return Err((StatusCode::UNAUTHORIZED, "sin token".into())); }
    dirs::list_dirs(&q.path, &dirs::home_dir(), q.hidden).map(Json).map_err(|e| (StatusCode::BAD_REQUEST, e))
}

#[derive(serde::Deserialize)]
struct LaunchReq { account_id: String, cwd: String, cols: Option<u16>, rows: Option<u16> }

async fn launch(State(app): State<Shared>, h: HeaderMap, Json(r): Json<LaunchReq>) -> Result<(StatusCode, Json<serde_json::Value>), (StatusCode, String)> {
    if !authorized(&app, &h) { return Err((StatusCode::UNAUTHORIZED, "sin token".into())); }
    // La cuenta debe ser una conocida: nunca se lanza "sin cuenta" ni con una carpeta de config arbitraria.
    let acc = app.accounts.iter().find(|a| a.id == r.account_id).ok_or((StatusCode::BAD_REQUEST, "cuenta desconocida".to_string()))?;
    let cwd = terminal::validate_cwd(&r.cwd).map_err(|e| (StatusCode::BAD_REQUEST, e))?;
    let mut ts = app.terminals.lock().unwrap();
    if ts.values().filter(|t| t.alive()).count() >= terminal::MAX_TERMINALS { return Err((StatusCode::TOO_MANY_REQUESTS, "demasiados terminales abiertos".into())); }
    let id = uuid::Uuid::new_v4().simple().to_string();
    let t = terminal::Terminal::spawn(id.clone(), acc.id.clone(), &app.claude_bin, &app.claude_args, cwd, &acc.config_dir, r.cols.unwrap_or(100), r.rows.unwrap_or(30))
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e))?;
    ts.insert(id.clone(), t);
    Ok((StatusCode::CREATED, Json(serde_json::json!({"id": id}))))
}

async fn terminals(State(app): State<Shared>, h: HeaderMap) -> Result<Json<Vec<terminal::TermInfo>>, StatusCode> {
    if !authorized(&app, &h) { return Err(StatusCode::UNAUTHORIZED); }
    Ok(Json(app.terminals.lock().unwrap().values().map(|t| t.info()).collect()))
}

async fn kill_terminal(State(app): State<Shared>, h: HeaderMap, UrlPath(id): UrlPath<String>) -> StatusCode {
    if !authorized(&app, &h) { return StatusCode::UNAUTHORIZED; }
    match app.terminals.lock().unwrap().remove(&id) { Some(t) => { t.kill(); StatusCode::NO_CONTENT } None => StatusCode::NOT_FOUND }
}

async fn term_ws(State(app): State<Shared>, h: HeaderMap, Query(q): Query<WsQuery>, UrlPath(id): UrlPath<String>, up: WebSocketUpgrade) -> Result<axum::response::Response, StatusCode> {
    if q.token.as_deref() != Some(app.token.as_str()) || !origin_ok(&h) { return Err(StatusCode::UNAUTHORIZED); }
    let t = app.terminals.lock().unwrap().get(&id).cloned().ok_or(StatusCode::NOT_FOUND)?;
    Ok(up.on_upgrade(move |sock| term_session(t, sock)))
}

/// Binario: bytes de entrada/salida. Texto del cliente: `{"resize":{"cols":N,"rows":N}}`. Texto del servidor: `{"exit":N}`.
async fn term_session(t: Arc<terminal::Terminal>, mut sock: WebSocket) {
    let (backlog, mut rx, exited) = t.subscribe();
    if !backlog.is_empty() && sock.send(Message::Binary(backlog.into())).await.is_err() { return; }
    if let Some(c) = exited { let _ = sock.send(Message::Text(serde_json::json!({"exit": c}).to_string().into())).await; return; }
    loop {
        tokio::select! {
            out = rx.recv() => match out {
                Ok(terminal::TermMsg::Out(b)) => if sock.send(Message::Binary(b.into())).await.is_err() { return },
                Ok(terminal::TermMsg::Exit(c)) => { let _ = sock.send(Message::Text(serde_json::json!({"exit": c}).to_string().into())).await; return; }
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => return,
            },
            inp = sock.recv() => match inp {
                Some(Ok(Message::Binary(b))) => t.write(&b),
                Some(Ok(Message::Text(s))) => if let Ok(v) = serde_json::from_str::<serde_json::Value>(&s) {
                    if let (Some(c), Some(r)) = (v["resize"]["cols"].as_u64(), v["resize"]["rows"].as_u64()) { t.resize(c.min(400) as u16, r.min(200) as u16); }
                },
                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => return,
                _ => {}
            },
        }
    }
}

#[derive(serde::Deserialize)]
struct WsQuery { token: Option<String> }

/// Una página web cualquiera puede abrir ws://localhost: además del token exigimos que el
/// Origin, si viene, sea loopback o el de la app de escritorio.
fn origin_ok(h: &HeaderMap) -> bool {
    let Some(o) = h.get(header::ORIGIN).and_then(|v| v.to_str().ok()) else { return true };
    ["http://127.0.0.1", "http://localhost", "tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"]
        .iter()
        .any(|ok| o == *ok || o.strip_prefix(ok).is_some_and(|r| r.starts_with(':')))
}

async fn ws(State(app): State<Shared>, h: HeaderMap, Query(q): Query<WsQuery>, up: WebSocketUpgrade) -> Result<axum::response::Response, StatusCode> {
    if q.token.as_deref() != Some(app.token.as_str()) || !origin_ok(&h) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    Ok(up.on_upgrade(move |sock| ws_session(app, sock)))
}

async fn ws_session(app: Shared, mut sock: WebSocket) {
    // Suscribirse ANTES del snapshot: así no se pierde ningún evento entre ambos.
    let mut rx = app.tx.subscribe();
    let snap = {
        let agents = app.store.lock().unwrap().agents();
        serde_json::json!({"type": "snapshot", "accounts": app.accounts, "agents": agents, "usage": app.usage_json()}).to_string()
    };
    if sock.send(Message::Text(snap.into())).await.is_err() { return; }
    loop {
        match rx.recv().await {
            Ok(m) => if sock.send(Message::Text(m.into())).await.is_err() { return },
            // Cliente lento: se perdieron mensajes, se le reenvía el estado completo.
            Err(broadcast::error::RecvError::Lagged(_)) => {
                let agents = app.store.lock().unwrap().agents();
                let m = serde_json::json!({"type": "snapshot", "accounts": app.accounts, "agents": agents, "usage": app.usage_json()}).to_string();
                if sock.send(Message::Text(m.into())).await.is_err() { return; }
            }
            Err(_) => return,
        }
    }
}

/// Respaldo sin hooks: mira los transcripts de cada cuenta. Bloquea (I/O): llamar desde un hilo.
/// Una sesión cuenta como abierta si hay un proceso `claude` vivo en su carpeta (aunque no escriba hace días) o,
/// sin esa información, si su transcript se tocó dentro de `RECENT`.
pub fn scan_transcripts(app: &App) {
    const RECENT: u64 = 2 * 3600;   // sin proceso vivo conocido: sesiones tocadas en las últimas 2 h
    const GRACE: u64 = 600;         // con procesos conocidos: una sesión sin proceso se da por cerrada tras 10 min quieta
    let now = SystemTime::now();
    let live = app.live_procs();
    for acc in &app.accounts {
        let alive = live.as_deref().map(|l| live_sessions(app, acc, l)).unwrap_or_default();
        let Ok(projects) = std::fs::read_dir(acc.projects_dir()) else { continue };
        for proj in projects.flatten().filter(|e| e.path().is_dir()) {
            let Ok(files) = std::fs::read_dir(proj.path()) else { continue };
            for f in files.flatten() {
                let p = f.path();
                if p.extension().and_then(|e| e.to_str()) != Some("jsonl") { continue; }
                let (Some(sid), Ok(meta)) = (p.file_stem().and_then(|s| s.to_str()), f.metadata()) else { continue };
                let age = meta.modified().ok().and_then(|m| now.duration_since(m).ok()).unwrap_or(Duration::ZERO).as_secs();
                let is_alive = alive.contains(sid);
                if !is_alive && age > RECENT { continue; }
                if !is_alive && live.is_some() && age > GRACE {
                    // Sabemos qué procesos hay y ninguno es esta sesión: se cerró.
                    let gone = app.store.lock().unwrap().end_transcript(sid);
                    if let Some(a) = gone { app.publish(&a); }
                    continue;
                }
                let (cwd, title) = transcript_meta(&p);
                let mut store = app.store.lock().unwrap();
                let changed = store.observe_transcript(sid, &acc.id, age);
                let meta = store.set_meta(sid, cwd, title, &p.to_string_lossy());
                drop(store);
                if let Some(a) = changed { app.publish(&a); }
                if let Some(a) = meta { app.publish(&a); }
            }
        }
    }
    // Un transcript borrado nunca aparece en el recorrido: se detecta por ausencia.
    let gone = app.store.lock().unwrap().reap_missing(|t| Path::new(t).exists());
    for a in gone { app.publish(&a); }
}

/// Ids de sesión abiertas de una cuenta: por cada carpeta con N procesos `claude`, los N transcripts más recientes de esa carpeta.
fn live_sessions(app: &App, acc: &Account, procs: &[live::LiveProc]) -> std::collections::HashSet<String> {
    let mut per_cwd: std::collections::HashMap<&str, usize> = Default::default();
    for p in procs.iter().filter(|p| app.account_of(p.config_dir.as_deref()).as_deref() == Some(acc.id.as_str())) {
        *per_cwd.entry(p.cwd.as_str()).or_default() += 1;
    }
    let mut out = std::collections::HashSet::new();
    for (cwd, n) in per_cwd {
        let Ok(files) = std::fs::read_dir(acc.projects_dir().join(live::encode_project(cwd))) else { continue };
        let mut v: Vec<(SystemTime, String)> = files.flatten()
            .filter(|e| e.path().extension().and_then(|x| x.to_str()) == Some("jsonl"))
            .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path().file_stem()?.to_str()?.to_string())))
            .collect();
        v.sort_by(|a, b| b.0.cmp(&a.0));
        out.extend(v.into_iter().take(n).map(|(_, id)| id));
    }
    out
}

/// Carpeta de trabajo y nombre de la sesión según el transcript. Lee solo el principio (cwd) y el final
/// (títulos). Prioridad del nombre: `/rename` > nombre de agente > título automático.
fn transcript_meta(path: &Path) -> (Option<String>, Option<String>) {
    use std::io::{Read, Seek, SeekFrom};
    let Ok(mut f) = std::fs::File::open(path) else { return (None, None) };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let mut head = vec![0u8; len.min(32 * 1024) as usize];
    let _ = f.read_exact(&mut head);
    let cwd = String::from_utf8_lossy(&head).lines()
        .filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok())
        .find_map(|v| v.get("cwd").and_then(|c| c.as_str()).map(String::from));
    let start = len.saturating_sub(128 * 1024);
    let mut tail = Vec::new();
    if f.seek(SeekFrom::Start(start)).is_ok() { let _ = f.read_to_end(&mut tail); }
    let (mut custom, mut agent, mut ai) = (None, None, None);
    for v in String::from_utf8_lossy(&tail).lines().filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok()) {
        let get = |k: &str| v.get(k).and_then(|x| x.as_str()).filter(|s| !s.trim().is_empty()).map(String::from);
        match v.get("type").and_then(|t| t.as_str()) {
            Some("custom-title") => custom = get("customTitle").or(custom),
            Some("agent-name") => agent = get("agentName").or(agent),
            Some("ai-title") => ai = get("aiTitle").or(ai),
            _ => {}
        }
    }
    (cwd, custom.or(agent).or(ai))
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

/// Carpeta con la UI compilada (`ui/dist`): `COLMENA_UI_DIR`, o `ui/dist` junto al repo si existe.
pub fn ui_dir() -> Option<PathBuf> {
    let c = std::env::var_os("COLMENA_UI_DIR").map(PathBuf::from).or_else(|| Some(PathBuf::from("ui/dist")))?;
    c.join("index.html").is_file().then_some(c)
}

pub fn router(app: Shared) -> Router {
    router_with_ui(app, ui_dir())
}

pub fn router_with_ui(app: Shared, ui: Option<PathBuf>) -> Router {
    let r = api(app);
    match ui {
        // Archivos estáticos públicos: no llevan secretos; el token solo gobierna /api y /ws.
        Some(dir) => r.fallback_service(tower_http::services::ServeDir::new(dir)),
        None => r,
    }
}

fn api(app: Shared) -> Router {
    Router::new()
        .route("/api/health", get(|| async { "ok" }))
        .route("/api/hook", post(hook))
        .route("/api/usage", post(usage))
        .route("/api/agents", get(agents))
        .route("/api/accounts", get(accounts))
        .route("/ws", get(ws))
        .route("/api/setup", get(setup_get).post(setup_post))
        .route("/api/launch", post(launch))
        .route("/api/dirs", get(dirs_list))
        .route("/api/terminals", get(terminals))
        .route("/api/terminals/{id}", axum::routing::delete(kill_terminal))
        .route("/term/{id}", get(term_ws))
        .with_state(app)
}

/// Cómo arrancar el servidor: lo comparten el binario `colmena-server` y la app de escritorio.
pub struct Config {
    pub home: PathBuf,
    pub accounts: Vec<Account>,
    pub claude_bin: String,
    pub claude_args: Vec<String>,
    pub ui_dir: Option<PathBuf>,
    /// 0 = puerto libre cualquiera.
    pub port: u16,
    pub hook_bin: PathBuf,
    pub statusline_bin: PathBuf,
}

pub struct Running { pub port: u16, pub token: String, pub app: Shared }

impl Running {
    /// URL de la oficina. El token va en la URL: es un secreto (quien la tenga ve y lanza agentes).
    pub fn url(&self) -> String { format!("http://127.0.0.1:{}/?token={}", self.port, self.token) }
}

/// Escucha solo en loopback (lanzar agentes es ejecución de comandos), publica puerto+token para los hooks
/// (`server.json`, 0600) y deja corriendo el servidor y el watcher de transcripts como tareas de tokio.
pub async fn start(cfg: Config) -> std::io::Result<Running> {
    let token = uuid::Uuid::new_v4().simple().to_string();
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", cfg.port)).await?;
    let port = listener.local_addr()?.port();

    let file = colmena_core::paths::server_file();
    std::fs::create_dir_all(file.parent().unwrap())?;
    std::fs::write(&file, serde_json::json!({"port": port, "token": token}).to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600))?;
    }

    let app = App::build(token.clone(), cfg.home, cfg.accounts, cfg.claude_bin, cfg.claude_args, cfg.hook_bin, cfg.statusline_bin);
    let scan = Arc::clone(&app);
    tokio::spawn(async move {
        loop {
            let a = Arc::clone(&scan);
            let _ = tokio::task::spawn_blocking(move || scan_transcripts(&a)).await;
            tokio::time::sleep(Duration::from_millis(1500)).await;
        }
    });
    let router = router_with_ui(Arc::clone(&app), cfg.ui_dir);
    tokio::spawn(async move { let _ = axum::serve(listener, router).await; });
    Ok(Running { port, token, app })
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
        let app = App::new("t".into(), d.path().into(), accounts);
        app.pin_live(None);   // sin consultar procesos reales: pruebas deterministas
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

    #[test]
    fn origin_rules() {
        let h = |o: &str| { let mut m = HeaderMap::new(); m.insert(header::ORIGIN, o.parse().unwrap()); m };
        assert!(origin_ok(&HeaderMap::new()) && origin_ok(&h("http://localhost:5173")) && origin_ok(&h("tauri://localhost")));
        assert!(!origin_ok(&h("https://evil.com")) && !origin_ok(&h("http://localhost.evil.com")));
    }

    #[test]
    fn transcript_scan_adopts_per_account() {
        let (d, a) = app();
        let dir = d.path().join(".claude-personal/projects/-p");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("sess1.jsonl"), "{}").unwrap();
        scan_transcripts(&a);
        let v = a.store.lock().unwrap().agents();
        assert_eq!((v[0].session_id.as_str(), v[0].account_id.as_deref()), ("sess1", Some("personal")));
    }

    #[test]
    fn live_processes_keep_old_sessions_and_retire_dead_ones() {
        use colmena_core::event::Status;
        let (d, a) = app();
        let cfg = d.path().join(".claude-personal");
        let hours_ago = |f: &std::path::Path, h: u64| {
            std::fs::File::options().write(true).open(f).unwrap().set_modified(SystemTime::now() - Duration::from_secs(h * 3600)).unwrap();
        };
        let mk = |cwd: &str, sid: &str, h: u64| {
            let dir = cfg.join("projects").join(live::encode_project(cwd));
            std::fs::create_dir_all(&dir).unwrap();
            let f = dir.join(format!("{sid}.jsonl")); std::fs::write(&f, "{}").unwrap(); hours_ago(&f, h);
        };
        mk("/work/vieja", "abierta", 100);   // 4 días quieta, pero con proceso vivo
        mk("/work/cerrada", "cerrada", 1);   // 1 h quieta y sin proceso
        mk("/work/vieja", "otra", 200);      // más vieja que "abierta" en la misma carpeta: un solo proceso => solo la más reciente
        // 1) sin información de procesos: ventana de 2 h
        a.pin_live(None);
        scan_transcripts(&a);
        let ids = |a: &Shared| a.store.lock().unwrap().agents().into_iter().map(|x| (x.session_id, x.status)).collect::<Vec<_>>();
        assert_eq!(ids(&a), vec![("cerrada".to_string(), Status::Idle)]);
        // 2) con procesos conocidos: se adopta la abierta (aunque vieja) y la cerrada se retira
        a.pin_live(Some(vec![live::LiveProc { cwd: "/work/vieja".into(), config_dir: Some(cfg.to_string_lossy().into()) }]));
        scan_transcripts(&a);
        let v = ids(&a);
        assert!(v.contains(&("abierta".to_string(), Status::Idle)), "{v:?}");
        assert!(v.contains(&("cerrada".to_string(), Status::Ended)), "{v:?}");
        assert!(!v.iter().any(|(s, _)| s == "otra"), "{v:?}");
    }

    #[test]
    fn scan_reads_name_and_cwd_and_reaps_deleted_sessions() {
        let (d, a) = app();
        let dir = d.path().join(".claude-personal/projects/-p");
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("sess2.jsonl");
        std::fs::write(&f, concat!(
            "{\"type\":\"user\",\"cwd\":\"/work/mi-app\"}\n",
            "{\"type\":\"ai-title\",\"aiTitle\":\"Titulo auto\"}\n",
            "{\"type\":\"agent-name\",\"agentName\":\"nombre-agente\"}\n",
            "{\"type\":\"custom-title\",\"customTitle\":\"Mi tab\"}\n")).unwrap();
        scan_transcripts(&a);
        let v = a.store.lock().unwrap().agents();
        assert_eq!((v[0].cwd.as_deref(), v[0].title.as_deref()), (Some("/work/mi-app"), Some("Mi tab")));
        std::fs::remove_file(&f).unwrap();
        scan_transcripts(&a);
        assert_eq!(a.store.lock().unwrap().agents()[0].status, colmena_core::event::Status::Ended);
    }

    #[tokio::test]
    async fn usage_is_tagged_by_account_and_requires_token() {
        let (d, a) = app();
        let r = router(a.clone());
        let body = |tok: &str| Request::post("/api/usage").header("authorization", format!("Bearer {tok}")).header("content-type", "application/json")
            .body(Body::from(serde_json::json!({"config_dir": d.path().join(".claude-trabajo"),
                "limits": {"five_hour": {"used_percentage": 42.0, "resets_at": 1}, "seven_day": null},
                "session_id": "s1", "context_pct": 8.0}).to_string())).unwrap();
        assert_eq!(r.clone().oneshot(body("mal")).await.unwrap().status(), 401);
        assert_eq!(r.oneshot(body("t")).await.unwrap().status(), 204);
        let u = a.usage_json();
        assert_eq!(u["limits"]["trabajo"]["five_hour"]["used_percentage"], 42.0);
        assert!(u["limits"].get("personal").is_none());
        assert_eq!(u["context"]["s1"], 8.0);
    }

    #[tokio::test]
    async fn setup_installs_per_account_and_refuses_bad_input() {
        let d = tempfile::tempdir().unwrap();
        for n in [".claude-personal", ".claude-trabajo"] { std::fs::create_dir(d.path().join(n)).unwrap(); }
        std::fs::write(d.path().join(".claude-trabajo/settings.json"), "{rota").unwrap();
        let fake = d.path().join("colmena-hook"); std::fs::write(&fake, "").unwrap();
        let a = App::build("t".into(), d.path().into(), colmena_core::account::discover(d.path()), "claude".into(), vec![], fake.clone(), fake.clone());
        let r = router(a);
        let post = |acc: &str, what: &str, action: &str, tok: &str| Request::post("/api/setup").header("authorization", format!("Bearer {tok}")).header("content-type", "application/json")
            .body(Body::from(serde_json::json!({"account_id": acc, "what": what, "action": action}).to_string())).unwrap();
        assert_eq!(r.clone().oneshot(post("personal", "hooks", "install", "mal")).await.unwrap().status(), 401);
        assert_eq!(r.clone().oneshot(post("inventada", "hooks", "install", "t")).await.unwrap().status(), 400);
        assert_eq!(r.clone().oneshot(post("personal", "hooks", "borrar-todo", "t")).await.unwrap().status(), 400);
        assert_eq!(r.clone().oneshot(post("personal", "hooks", "install", "t")).await.unwrap().status(), 200);
        assert!(installer::is_installed(&d.path().join(".claude-personal/settings.json")));
        // un settings.json roto no se toca: 409 con el motivo, y las otras cuentas no se ven afectadas
        assert_eq!(r.clone().oneshot(post("trabajo", "hooks", "install", "t")).await.unwrap().status(), 409);
        assert_eq!(std::fs::read_to_string(d.path().join(".claude-trabajo/settings.json")).unwrap(), "{rota");
        let list = r.oneshot(Request::get("/api/setup").header("authorization", "Bearer t").body(Body::empty()).unwrap()).await.unwrap();
        let v: serde_json::Value = serde_json::from_slice(&list.into_body().collect().await.unwrap().to_bytes()).unwrap();
        let row = |id: &str| v.as_array().unwrap().iter().find(|x| x["id"] == id).unwrap().clone();
        assert_eq!((row("personal")["hooks"].as_bool(), row("trabajo")["hooks"].as_bool()), (Some(true), Some(false)));
    }
}
