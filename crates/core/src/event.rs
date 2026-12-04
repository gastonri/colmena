//! Evento que Claude Code entrega a un hook por stdin, ya etiquetado con su cuenta.
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Lo que nos importa del JSON del hook; el resto se conserva en `extra`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HookPayload {
    pub session_id: String,
    #[serde(default)]
    pub hook_event_name: String,
    #[serde(default)]
    pub cwd: Option<String>,
    #[serde(default)]
    pub transcript_path: Option<String>,
    #[serde(default)]
    pub tool_name: Option<String>,
    #[serde(default)]
    pub message: Option<String>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Envelope {
    /// `None` si no se pudo determinar la cuenta (se muestra como desconocida).
    pub account_id: Option<String>,
    pub payload: HookPayload,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Idle,
    Working,
    /// Necesita input o permiso del usuario.
    Waiting,
    Ended,
}

/// Lo que el hook envía: payload crudo + el `CLAUDE_CONFIG_DIR` de su proceso.
/// El servidor resuelve la cuenta, así el hook queda mínimo y rápido.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HookRequest {
    pub config_dir: Option<String>,
    pub payload: HookPayload,
}
