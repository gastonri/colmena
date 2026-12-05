import { render } from "./render";
import { Sim } from "./sim";
import { Notifier, nameOf, projectOf, type Notice } from "./notify";
import { murmurLevel, Sound } from "./sound";
import { loadSettings, saveSettings } from "./settings";
import { barColor, clampPct, limitText } from "./usageUi";
import { Dock } from "./term";
import { applySetup, confirmText, fetchSetup, type What } from "./setup";
import { loadRecent, pushRecent, validateLaunch } from "./launch";
import { apiDirs, buildSuggestions, type Suggestion } from "./dirs";
import { loadSprites } from "./sprites";
import { State } from "./state";
import type { Agent, ServerMsg } from "./types";

const st = new State();
const sim = new Sim();
const hourParam = new URLSearchParams(location.search).get("hour");   // ?hour=22 fuerza la hora (pruebas)
let last = 0;
const notifier = new Notifier();
const sound = new Sound();
const store = (() => { try { return window.localStorage; } catch { return null; } })();
const cfg = loadSettings(store);
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const note = document.getElementById("cfg-note")!;
const canvas = document.getElementById("c") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const list = document.getElementById("list")!;
const conn = document.getElementById("conn")!;
Object.assign(window, { __colmena: st, __sim: sim });      // para pruebas e2e

function fit() {
  const r = canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
  canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d);
}
new ResizeObserver(fit).observe(canvas); fit();

const label: Record<Agent["status"], string> = { idle: "libre", working: "trabajando", waiting: "ESPERA", ended: "terminó" };
let shown = -1;
function panel() {
  if (shown === st.version) return;
  shown = st.version;
  const ag = [...st.agents.values()];
  list.replaceChildren(...st.accounts.flatMap((acc) => {
    const mine = ag.filter((a) => a.account_id === acc.id);
    const head = document.createElement("div"); head.className = "acc";
    const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = acc.color;
    head.append(dot, `${acc.name} (${mine.length})`);
    const lim = st.usage.limits[acc.id], nowSec = Date.now() / 1000;
    const bars = (["five_hour", "seven_day"] as const).flatMap((k) => {
      const w = lim?.[k]; if (!w) return [];
      const row = document.createElement("div"); row.className = "lim";
      const bar = document.createElement("div"); bar.className = "bar";
      const fill = document.createElement("div"); fill.className = "fill"; fill.style.width = clampPct(w.used_percentage) + "%"; fill.style.background = barColor(w.used_percentage);
      bar.append(fill); const t = document.createElement("small"); t.textContent = limitText(k === "five_hour" ? "5h" : "7d", w, nowSec);
      row.append(bar, t); return [row];
    });
    return [head, ...bars, ...mine.map((a) => {
      const row = document.createElement("div"); row.className = "ag";
      const n = document.createElement("span"); n.textContent = nameOf(a); n.title = `${a.title ? projectOf(a) + " · " : ""}${a.session_id}`;
      const ctxPct = st.usage.context[a.session_id];
      const s = document.createElement("small"); s.textContent = label[a.status] + (a.tool && a.status === "working" ? ` · ${a.tool}` : "") + (ctxPct !== undefined ? ` · ctx ${Math.round(ctxPct)}%` : "");
      row.append(n, s); return row;
    })];
  }));
}

function applySettings() {
  $("cfg-sound").checked = cfg.sound; $("cfg-desktop").checked = cfg.desktop; $("cfg-ambient").checked = cfg.ambient;
  if ((cfg.sound || cfg.ambient) && !sound.ready) note.textContent = "Hacé clic en la página para activar el audio.";
}
function toggle(key: "sound" | "desktop" | "ambient", on: boolean) {
  cfg[key] = on; note.textContent = "";
  if (on && (key === "sound" || key === "ambient") && !sound.enable()) { cfg[key] = false; note.textContent = "Este navegador no permite audio."; }
  if (on && key === "desktop") {
    if (typeof Notification === "undefined") { cfg.desktop = false; note.textContent = "Este navegador no soporta notificaciones."; }
    else void Notification.requestPermission().then((p) => { if (p !== "granted") { cfg.desktop = false; note.textContent = "Permiso de notificaciones denegado."; } saveSettings(store, cfg); applySettings(); });
  }
  saveSettings(store, cfg); applySettings();
}
for (const k of ["sound", "desktop", "ambient"] as const) $("cfg-" + k).addEventListener("change", (e) => toggle(k, (e.target as HTMLInputElement).checked));
// El audio solo puede arrancar tras un gesto: el primer clic reactiva lo que quedó guardado.
window.addEventListener("pointerdown", () => { if ((cfg.sound || cfg.ambient) && !sound.ready) { sound.enable(); applySettings(); } }, { once: true });
applySettings();

function handle(notices: Notice[]) {
  for (const n of notices) {
    if (cfg.sound && sound.ready) sound.chime(n.kind);
    if (cfg.desktop && typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden)
      new Notification(n.text, { tag: n.session_id, silent: true });         // el sonido lo manejamos nosotros
  }
  const w = notifier.waitingCount();
  document.title = w > 0 ? `(${w}) Colmena` : "Colmena";
}
setInterval(() => handle(notifier.tick(Date.now())), 5000);
setInterval(() => {                                                          // teclas sueltas: más agentes trabajando, más clics
  const working = [...st.agents.values()].filter((a) => a.status === "working").length;
  if (cfg.ambient && sound.ready) { sound.setMurmur(murmurLevel(working)); if (Math.random() < Math.min(0.9, working * 0.25)) sound.click(); }
  else if (sound.ready) sound.setMurmur(0);
}, 250);

// --- Lanzar agentes ---
const token = new URLSearchParams(location.search).get("token") ?? "";
const dock = new Dock(document.getElementById("dock")!, document.getElementById("tabs")!, document.getElementById("tbody")!, token, () => fit());
const lform = document.getElementById("lform")!, lerr = document.getElementById("lerr")!;
const lacc = document.getElementById("l-acc") as HTMLSelectElement, lcwd = document.getElementById("l-cwd") as HTMLInputElement;
function fillLaunchForm() {
  const prev = lacc.value;
  lacc.replaceChildren(...st.accounts.map((a) => { const o = document.createElement("option"); o.value = a.id; o.textContent = a.name; return o; }));
  if (st.accounts.some((a) => a.id === prev)) lacc.value = prev;
}
// Autocompletado de carpetas: al escribir (o al enfocar) lista las subcarpetas; clic o Tab/Enter descienden.
const lsug = document.getElementById("l-sug")!;
let sugItems: Suggestion[] = [], sugAct = -1, sugSeq = 0, sugTimer: number | undefined;
function renderSug() {
  lsug.hidden = sugItems.length === 0;
  lsug.replaceChildren(...sugItems.map((s, i) => {
    const d = document.createElement("div"); d.className = `${s.kind}${i === sugAct ? " act" : ""}`; d.textContent = s.label; d.title = s.value;
    d.addEventListener("mousedown", (e) => { e.preventDefault(); pickSug(i); });     // mousedown: no pierde el foco del input
    return d;
  }));
  lsug.children[sugAct]?.scrollIntoView({ block: "nearest" });
}
async function refreshSug() {
  const seq = ++sugSeq, text = lcwd.value;
  const l = await apiDirs(token, text);
  if (seq !== sugSeq) return;                                  // llegó una respuesta vieja
  sugItems = l ? buildSuggestions(text, l, loadRecent(store)) : []; sugAct = -1; renderSug();
}
function pickSug(i: number) { const s = sugItems[i]; if (!s) return; lcwd.value = s.value; lcwd.focus(); void refreshSug(); }
const closeSug = () => { sugSeq++; sugItems = []; sugAct = -1; renderSug(); };
lcwd.addEventListener("input", () => { clearTimeout(sugTimer); sugTimer = window.setTimeout(() => void refreshSug(), 120); });
lcwd.addEventListener("focus", () => void refreshSug());
lcwd.addEventListener("blur", closeSug);
document.getElementById("launch")!.addEventListener("click", () => { fillLaunchForm(); lform.classList.toggle("open"); lerr.textContent = ""; lcwd.focus(); });
document.getElementById("l-cancel")!.addEventListener("click", () => { closeSug(); lform.classList.remove("open"); });
async function doLaunch() {
  const bad = validateLaunch(lacc.value, lcwd.value);
  if (bad) { lerr.textContent = bad; return; }
  lerr.textContent = "Lanzando…";
  const err = await dock.launch(lacc.value, lcwd.value);
  if (err) { lerr.textContent = err; return; }
  pushRecent(store, lcwd.value); lerr.textContent = ""; lform.classList.remove("open");
}
document.getElementById("l-go")!.addEventListener("click", () => void doLaunch());
lcwd.addEventListener("keydown", (e) => {
  const open = sugItems.length > 0;
  if (e.key === "ArrowDown" && open) { e.preventDefault(); sugAct = (sugAct + 1) % sugItems.length; renderSug(); }
  else if (e.key === "ArrowUp" && open) { e.preventDefault(); sugAct = (sugAct - 1 + sugItems.length) % sugItems.length; renderSug(); }
  else if (e.key === "Tab" && open) { e.preventDefault(); pickSug(sugAct >= 0 ? sugAct : 0); }
  else if (e.key === "Escape" && open) { e.preventDefault(); closeSug(); }
  else if (e.key === "Enter") { if (open && sugAct >= 0) { e.preventDefault(); pickSug(sugAct); } else void doLaunch(); }
});
loadSprites();
void dock.restore();

function connect(delay = 500) {
  const token = new URLSearchParams(location.search).get("token") ?? "";
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?token=${encodeURIComponent(token)}`);
  ws.onopen = () => { conn.textContent = "● conectado"; conn.style.color = "#7bd88f"; delay = 500; };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data) as ServerMsg, now = Date.now();
    st.apply(m, now);
    handle((m.type === "snapshot" ? m.agents : m.type === "agent" ? [m.agent] : []).flatMap((a) => notifier.observe(a, now)));
  };
  ws.onclose = () => {
    conn.textContent = "● sin conexión, reintentando"; conn.style.color = "#f27b8a";
    setTimeout(() => connect(Math.min(delay * 2, 8000)), delay);
  };
}
connect();

function frame(t: number) {
  const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;           // tope: una pestaña dormida no teletransporta a nadie
  last = t;
  const d = new Date();
  render(ctx, st, sim, canvas.width, canvas.height, t, Date.now(), dt, hourParam !== null ? Number(hourParam) : d.getHours() + d.getMinutes() / 60);
  panel();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Panel de conexión (hooks / uso por cuenta)
const cpanel = document.getElementById("conn-panel")!;
async function renderConn() {
  const rows = await fetchSetup(token);
  cpanel.replaceChildren();
  if (!rows.length) { cpanel.textContent = "Sin permiso o sin cuentas (abrí con la URL que lleva el token)."; return; }
  for (const r of rows) {
    const box = document.createElement("div"); box.className = "acc";
    const h = document.createElement("b"); h.textContent = r.name || r.id; box.append(h);
    for (const [what, label, on] of [["hooks", "Eventos (hooks)", r.hooks], ["usage", "Uso y contexto", r.usage]] as [What, string, boolean][]) {
      const line = document.createElement("div"); const t = document.createElement("span"); t.textContent = `${label}: ${on ? "sí" : "no"}`;
      const b = document.createElement("button"); b.textContent = on ? "Quitar" : "Instalar";
      b.addEventListener("click", async () => {
        if (!confirm(confirmText(r, what, !on))) return;
        const e = await applySetup(token, r.id, what, !on);
        if (e) alert(e);
        void renderConn();
      });
      line.append(t, b); box.append(line);
    }
    cpanel.append(box);
  }
}
document.getElementById("conn-btn")!.addEventListener("click", () => { cpanel.classList.toggle("open"); if (cpanel.classList.contains("open")) void renderConn(); });
