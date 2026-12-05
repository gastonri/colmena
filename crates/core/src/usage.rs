//! Uso del plan y contexto, tal como los reporta la línea de estado de Claude Code. Solo se conserva
//! lo imprescindible, campo por campo: nada del resto de la entrada (cwd, modelo, costo) sale del proceso.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Window { pub used_percentage: f64, pub resets_at: Option<u64> }

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Limits { pub five_hour: Option<Window>, pub seven_day: Option<Window> }

/// Lo que el reporte puede traer: cualquiera de las dos partes, o ambas.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UsageReport {
    pub config_dir: Option<String>,
    pub limits: Option<Limits>,
    pub session_id: Option<String>,
    pub context_pct: Option<f64>,
}

fn pct(v: &Value) -> Option<f64> {
    let n = v.as_f64()?;
    n.is_finite().then(|| n.clamp(0.0, 100.0))                       // valores raros no deben romper las barras
}
fn window(v: &Value) -> Option<Window> {
    let used = pct(v.get("used_percentage")?)?;
    Some(Window { used_percentage: used, resets_at: v.get("resets_at").and_then(Value::as_u64) })
}

/// Extrae del JSON de la línea de estado SOLO límites y contexto. `None` si no hay ninguno
/// (antes de la primera respuesta, o en cuentas sin `rate_limits`).
pub fn parse_statusline(input: &str, config_dir: Option<String>) -> Option<UsageReport> {
    let v: Value = serde_json::from_str(input).ok()?;
    let limits = v.get("rate_limits").filter(|r| r.is_object()).map(|r| Limits {
        five_hour: r.get("five_hour").and_then(window), seven_day: r.get("seven_day").and_then(window),
    }).filter(|l| l.five_hour.is_some() || l.seven_day.is_some());
    let sid = v.get("session_id").and_then(Value::as_str).map(str::to_owned);
    let ctx = v.get("context_window").and_then(|c| c.get("used_percentage")).and_then(pct);
    let (session_id, context_pct) = match (sid, ctx) { (Some(s), Some(c)) => (Some(s), Some(c)), _ => (None, None) };
    (limits.is_some() || context_pct.is_some()).then_some(UsageReport { config_dir, limits, session_id, context_pct })
}

/// Último estado conocido por cuenta (límites) y por sesión (contexto).
#[derive(Default)]
pub struct UsageStore { limits: HashMap<String, Limits>, context: HashMap<String, f64> }

impl UsageStore {
    pub fn apply(&mut self, account_id: Option<&str>, r: &UsageReport) {
        if let (Some(a), Some(l)) = (account_id, &r.limits) {
            let cur = self.limits.entry(a.to_owned()).or_default();
            if l.five_hour.is_some() { cur.five_hour = l.five_hour; }      // una ventana ausente no borra la conocida
            if l.seven_day.is_some() { cur.seven_day = l.seven_day; }
        }
        if let (Some(s), Some(c)) = (&r.session_id, r.context_pct) { self.context.insert(s.clone(), c); }
    }
    pub fn limits(&self) -> &HashMap<String, Limits> { &self.limits }
    pub fn context(&self) -> &HashMap<String, f64> { &self.context }
}

#[cfg(test)]
mod tests {
    use super::*;
    const FULL: &str = r#"{"session_id":"s1","cwd":"/secreto","model":{"id":"x"},"cost":{"total":1.2},
        "rate_limits":{"five_hour":{"used_percentage":42,"resets_at":1738425600},"seven_day":{"used_percentage":18.5,"resets_at":1738857600}},
        "context_window":{"used_percentage":8,"context_window_size":200000}}"#;

    #[test]
    fn extracts_only_limits_and_context() {
        let r = parse_statusline(FULL, Some("/c".into())).unwrap();
        assert_eq!(r.limits.as_ref().unwrap().five_hour, Some(Window { used_percentage: 42.0, resets_at: Some(1738425600) }));
        assert_eq!(r.limits.unwrap().seven_day.unwrap().used_percentage, 18.5);
        assert_eq!((r.session_id.as_deref(), r.context_pct), (Some("s1"), Some(8.0)));
        let out = serde_json::to_string(&parse_statusline(FULL, None).unwrap()).unwrap();
        assert!(!out.contains("secreto") && !out.contains("cost") && !out.contains("model"));   // nada más sale
    }
    #[test]
    fn partial_or_missing_data() {
        assert!(parse_statusline(r#"{"session_id":"s","cwd":"/x"}"#, None).is_none());          // antes de la 1ª respuesta
        assert!(parse_statusline("no es json", None).is_none());
        assert!(parse_statusline(r#"{"rate_limits":{}}"#, None).is_none());
        let only_ctx = parse_statusline(r#"{"session_id":"s","context_window":{"used_percentage":50}}"#, None).unwrap();
        assert!(only_ctx.limits.is_none() && only_ctx.context_pct == Some(50.0));
        assert!(parse_statusline(r#"{"context_window":{"used_percentage":50}}"#, None).is_none()); // contexto sin sesión no sirve
    }
    #[test]
    fn clamps_weird_numbers() {
        let r = parse_statusline(r#"{"session_id":"s","context_window":{"used_percentage":250}}"#, None).unwrap();
        assert_eq!(r.context_pct, Some(100.0));
        let r = parse_statusline(r#"{"rate_limits":{"five_hour":{"used_percentage":-4}}}"#, None).unwrap();
        assert_eq!(r.limits.unwrap().five_hour.unwrap().used_percentage, 0.0);
    }
    #[test]
    fn store_keeps_accounts_apart_and_partial_updates_dont_erase() {
        let mut s = UsageStore::default();
        s.apply(Some("trabajo"), &parse_statusline(FULL, None).unwrap());
        s.apply(Some("cliente"), &parse_statusline(r#"{"rate_limits":{"five_hour":{"used_percentage":90}}}"#, None).unwrap());
        s.apply(Some("trabajo"), &parse_statusline(r#"{"rate_limits":{"five_hour":{"used_percentage":50}}}"#, None).unwrap());
        assert_eq!(s.limits()["trabajo"].five_hour.unwrap().used_percentage, 50.0);
        assert_eq!(s.limits()["trabajo"].seven_day.unwrap().used_percentage, 18.5);   // la otra ventana sigue
        assert_eq!(s.limits()["cliente"].five_hour.unwrap().used_percentage, 90.0);
        assert!(s.limits()["cliente"].seven_day.is_none());
        assert_eq!(s.context()["s1"], 8.0);
    }
}
