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
    /// Nombre de la sesión (`/rename`, nombre de agente o título automático) leído del transcript.
    pub title: Option<String>,
    /// Ruta del transcript: sirve para detectar que se borró la sesión. No sale hacia la UI.
    #[serde(skip)]
    pub transcript: Option<String>,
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
            title: None,
            transcript: None,
        });
        a.source = Source::Hook; // un hook siempre gana sobre lo adivinado por transcript
        if env.account_id.is_some() {
            a.account_id = env.account_id;
        }
        if p.cwd.is_some() {
            a.cwd = p.cwd;
        }
        if p.transcript_path.is_some() {
            a.transcript = p.transcript_path;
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
                    cwd: None, status, tool: None, last_event: "transcript".into(), title: None, transcript: None };
                self.agents.insert(session_id.into(), a.clone());
                Some(a)
            }
        }
    }

    /// Completa lo que se lee del transcript (carpeta, nombre, ruta). Devuelve el agente si cambió algo visible.
    pub fn set_meta(&mut self, session_id: &str, cwd: Option<String>, title: Option<String>, path: &str) -> Option<Agent> {
        let a = self.agents.get_mut(session_id)?;
        let mut changed = false;
        if a.cwd.is_none() && cwd.is_some() { a.cwd = cwd; changed = true; }
        if title.is_some() && a.title != title { a.title = title; changed = true; }
        if a.transcript.is_none() { a.transcript = Some(path.into()); }
        changed.then(|| a.clone())
    }

    /// Sesión adivinada por transcript cuyo proceso ya no existe: pasa a `ended`. Los agentes con hooks no se tocan
    /// (ellos avisan su `SessionEnd`).
    pub fn end_transcript(&mut self, session_id: &str) -> Option<Agent> {
        let a = self.agents.get_mut(session_id)?;
        if a.source != Source::Transcript || a.status == Status::Ended { return None; }
        a.status = Status::Ended; a.tool = None; a.last_event = "process_gone".into();
        Some(a.clone())
    }

    /// Sesiones cuyo transcript ya no existe (se borró desde Claude Code): pasan a `ended`
    /// para que salgan de la oficina. Claude no emite `SessionEnd` al borrar.
    pub fn reap_missing(&mut self, exists: impl Fn(&str) -> bool) -> Vec<Agent> {
        let mut out = vec![];
        for a in self.agents.values_mut() {
            if a.status == Status::Ended { continue; }
            if a.transcript.as_deref().is_some_and(|t| !exists(t)) {
                a.status = Status::Ended; a.tool = None; a.last_event = "transcript_deleted".into();
                out.push(a.clone());
            }
        }
        out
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
    fn meta_del_transcript_y_borrado_de_sesion() {
        let mut s = Store::default();
        s.observe_transcript("x", "personal", 1);
        let a = s.set_meta("x", Some("/p/mi-app".into()), Some("Arreglar login".into()), "/t/x.jsonl").unwrap();
        assert_eq!((a.cwd.as_deref(), a.title.as_deref()), (Some("/p/mi-app"), Some("Arreglar login")));
        assert!(s.set_meta("x", Some("/p/mi-app".into()), Some("Arreglar login".into()), "/t/x.jsonl").is_none()); // sin cambios, sin ruido
        assert!(s.reap_missing(|_| true).is_empty());
        let r = s.reap_missing(|_| false);
        assert_eq!((r.len(), r[0].status), (1, Status::Ended));
        assert!(s.reap_missing(|_| false).is_empty()); // ya terminada, no se repite
    }

    #[test]
    fn end_transcript_solo_afecta_a_los_adivinados() {
        let mut s = Store::default();
        s.observe_transcript("t", "personal", 100);
        s.apply(ev("h", "personal", "SessionStart", None));
        assert_eq!(s.end_transcript("t").unwrap().status, Status::Ended);
        assert!(s.end_transcript("t").is_none());   // ya terminada
        assert!(s.end_transcript("h").is_none());   // con hooks: la decide su SessionEnd
        assert!(s.end_transcript("nadie").is_none());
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
