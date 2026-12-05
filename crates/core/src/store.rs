//! Estado de los agentes: una sesión de Claude Code = un agente.
use crate::event::{Envelope, Status};
use serde::Serialize;
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Source { Hook, Transcript }

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Agent {
    pub source: Source,
    pub session_id: String,
    pub account_id: Option<String>,
    pub cwd: Option<String>,
    pub status: Status,
    pub tool: Option<String>,
    pub last_event: String,
}

#[derive(Default)]
pub struct Store {
    agents: HashMap<String, Agent>,
}

impl Store {
    pub fn apply(&mut self, env: Envelope) -> Agent {
        let p = env.payload;
        let a = self.agents.entry(p.session_id.clone()).or_insert_with(|| Agent {
            source: Source::Hook,
            session_id: p.session_id.clone(),
            account_id: env.account_id.clone(),
            cwd: None,
            status: Status::Idle,
            tool: None,
            last_event: String::new(),
        });
        a.source = Source::Hook; // un hook siempre gana sobre lo adivinado por transcript
        if env.account_id.is_some() {
            a.account_id = env.account_id;
        }
        if p.cwd.is_some() {
            a.cwd = p.cwd;
        }
        match p.hook_event_name.as_str() {
            "SessionStart" => { a.status = Status::Idle; a.tool = None; }
            "UserPromptSubmit" => { a.status = Status::Working; a.tool = None; }
            "PreToolUse" => { a.status = Status::Working; a.tool = p.tool_name; }
            "PostToolUse" => { a.status = Status::Working; }
            // `idle_prompt` es Claude avisando que terminó y espera tu próximo mensaje: no necesita
            // atención urgente. Cualquier otro tipo (permission_prompt, elicitation_dialog, o una
            // versión sin `notification_type`) sí cuenta como espera.
            "Notification" => match p.extra.get("notification_type").and_then(|v| v.as_str()) {
                Some("idle_prompt") => { a.status = Status::Idle; a.tool = None; }
                _ => { a.status = Status::Waiting; }
            },
            "Stop" => { a.status = Status::Idle; a.tool = None; }
            "SessionEnd" => { a.status = Status::Ended; a.tool = None; }
            _ => {}
        }
        a.last_event = p.hook_event_name;
        a.clone()
    }

    /// Respaldo sin hooks: un transcript tocado hace `age_secs` segundos.
    /// Solo crea/actualiza agentes que NO vienen de hooks. Devuelve el agente si cambió.
    pub fn observe_transcript(&mut self, session_id: &str, account_id: &str, age_secs: u64) -> Option<Agent> {
        let status = if age_secs <= 3 { Status::Working } else { Status::Idle };
        match self.agents.get_mut(session_id) {
            Some(a) if a.source == Source::Hook => None,
            Some(a) if a.status == status => None,
            Some(a) => { a.status = status; Some(a.clone()) }
            None => {
                let a = Agent { source: Source::Transcript, session_id: session_id.into(), account_id: Some(account_id.into()),
                    cwd: None, status, tool: None, last_event: "transcript".into() };
                self.agents.insert(session_id.into(), a.clone());
                Some(a)
            }
        }
    }

    pub fn agents(&self) -> Vec<Agent> {
        let mut v: Vec<_> = self.agents.values().cloned().collect();
        v.sort_by(|a, b| a.session_id.cmp(&b.session_id));
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::HookPayload;

    fn ev(sid: &str, acc: &str, name: &str, tool: Option<&str>) -> Envelope {
        Envelope {
            account_id: Some(acc.into()),
            payload: HookPayload {
                session_id: sid.into(), hook_event_name: name.into(), cwd: Some("/p".into()),
                transcript_path: None, tool_name: tool.map(Into::into), message: None, extra: Default::default(),
            },
        }
    }

    #[test]
    fn lifecycle_and_account_isolation() {
        let mut s = Store::default();
        s.apply(ev("a", "trabajo", "SessionStart", None));
        s.apply(ev("b", "cliente", "SessionStart", None));
        let a = s.apply(ev("a", "trabajo", "PreToolUse", Some("Edit")));
        assert_eq!((a.status, a.tool.as_deref()), (Status::Working, Some("Edit")));
        assert_eq!(s.apply(ev("a", "trabajo", "Notification", None)).status, Status::Waiting);
        assert_eq!(s.apply(ev("a", "trabajo", "Stop", None)).status, Status::Idle);
        let all = s.agents();
        assert_eq!(all.len(), 2);
        assert_eq!(all[1].account_id.as_deref(), Some("cliente"));
        assert_eq!(all[1].status, Status::Idle);
    }

    fn notif(sid: &str, kind: Option<&str>) -> Envelope {
        let mut e = ev(sid, "personal", "Notification", None);
        if let Some(k) = kind {
            e.payload.extra.insert("notification_type".into(), k.into());
        }
        e
    }

    #[test]
    fn idle_prompt_no_es_espera() {
        // Payload real capturado con Claude Code 2.1.337 (fase 2b)
        let mut s = Store::default();
        s.apply(ev("a", "personal", "Stop", None));
        assert_eq!(s.apply(notif("a", Some("idle_prompt"))).status, Status::Idle);
    }

    #[test]
    fn permiso_y_tipos_desconocidos_si_son_espera() {
        let mut s = Store::default();
        assert_eq!(s.apply(notif("a", Some("permission_prompt"))).status, Status::Waiting);
        assert_eq!(s.apply(notif("b", Some("elicitation_dialog"))).status, Status::Waiting);
        assert_eq!(s.apply(notif("c", None)).status, Status::Waiting); // versiones sin el campo
    }

    #[test]
    fn transcript_adopts_but_hooks_win() {
        let mut s = Store::default();
        assert_eq!(s.observe_transcript("x", "personal", 1).unwrap().status, Status::Working);
        assert!(s.observe_transcript("x", "personal", 2).is_none()); // sin cambio, sin ruido
        assert_eq!(s.observe_transcript("x", "personal", 30).unwrap().status, Status::Idle);
        s.apply(ev("x", "personal", "PreToolUse", Some("Bash")));
        assert_eq!(s.agents()[0].source, Source::Hook);
        assert!(s.observe_transcript("x", "personal", 30).is_none()); // ya no lo pisa
    }
}
