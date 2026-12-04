import { render } from "./render";
import { State } from "./state";
import type { Agent, ServerMsg } from "./types";

const st = new State();
const canvas = document.getElementById("c") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const list = document.getElementById("list")!;
const conn = document.getElementById("conn")!;
(window as unknown as { __colmena: State }).__colmena = st;      // para pruebas e2e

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
    return [head, ...mine.map((a) => {
      const row = document.createElement("div"); row.className = "ag";
      const n = document.createElement("span"); n.textContent = (a.cwd?.split(/[\\/]/).filter(Boolean).pop()) || a.session_id.slice(0, 8);
      const s = document.createElement("small"); s.textContent = label[a.status] + (a.tool && a.status === "working" ? ` · ${a.tool}` : "");
      row.append(n, s); return row;
    })];
  }));
}

function connect(delay = 500) {
  const token = new URLSearchParams(location.search).get("token") ?? "";
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?token=${encodeURIComponent(token)}`);
  ws.onopen = () => { conn.textContent = "● conectado"; conn.style.color = "#7bd88f"; delay = 500; };
  ws.onmessage = (e) => { st.apply(JSON.parse(e.data) as ServerMsg); };
  ws.onclose = () => {
    conn.textContent = "● sin conexión, reintentando"; conn.style.color = "#f27b8a";
    setTimeout(() => connect(Math.min(delay * 2, 8000)), delay);
  };
}
connect();

function frame(t: number) {
  render(ctx, st, canvas.width, canvas.height, t, Date.now());
  panel();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
