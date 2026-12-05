// Pestañas de terminal (xterm.js) conectadas al PTY del servidor por WebSocket.
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { apiLaunch, tabTitle, type TermInfo } from "./launch";

interface Tab { id: string; title: string; term: Terminal; fit: FitAddon; ws: WebSocket; el: HTMLDivElement; tab: HTMLElement; alive: boolean }

export class Dock {
  private tabs = new Map<string, Tab>();
  private active: string | null = null;
  constructor(private root: HTMLElement, private bar: HTMLElement, private body: HTMLElement, private token: string, private onChange: () => void) {
    new ResizeObserver(() => this.refit()).observe(body);
  }
  get count() { return this.tabs.size; }

  async launch(accountId: string, cwd: string): Promise<string | null> {
    const r = await apiLaunch(this.token, accountId, cwd, 100, 28);
    if ("error" in r) return r.error;
    this.attach({ id: r.id, account_id: accountId, cwd, alive: true });
    return null;
  }

  /** Al cargar la página: reconectar a los terminales que ya existían en el servidor. */
  async restore() {
    try {
      const r = await fetch("/api/terminals", { headers: { authorization: `Bearer ${this.token}` } });
      if (r.ok) for (const t of (await r.json()) as TermInfo[]) if (t.alive && !this.tabs.has(t.id)) this.attach(t);
    } catch { /* sin servidor todavía */ }
  }

  private attach(info: TermInfo) {
    const el = document.createElement("div"); el.className = "term"; el.hidden = true; this.body.append(el);
    const term = new Terminal({ fontSize: 13, cursorBlink: true, theme: { background: "#0e0f13" }, scrollback: 5000 });
    const fit = new FitAddon(); term.loadAddon(fit); term.open(el);
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/term/${info.id}?token=${encodeURIComponent(this.token)}`);
    ws.binaryType = "arraybuffer";
    const enc = new TextEncoder();
    const tab: Tab = { id: info.id, title: tabTitle(info), term, fit, ws, el, alive: true, tab: document.createElement("div") };
    ws.onmessage = (e) => {
      if (typeof e.data === "string") {
        const code = (JSON.parse(e.data) as { exit?: number }).exit;
        if (code !== undefined) { tab.alive = false; term.write(`\r\n\x1b[90m[el proceso terminó, código ${code}]\x1b[0m\r\n`); this.render(); }
      } else term.write(new Uint8Array(e.data as ArrayBuffer));
    };
    ws.onopen = () => this.sendSize(tab);
    term.onData((d) => { if (ws.readyState === WebSocket.OPEN) ws.send(enc.encode(d)); });
    this.tabs.set(info.id, tab);
    this.show(info.id);
  }

  private sendSize(t: Tab) { if (t.ws.readyState === WebSocket.OPEN) t.ws.send(JSON.stringify({ resize: { cols: t.term.cols, rows: t.term.rows } })); }
  private refit() { const t = this.active ? this.tabs.get(this.active) : undefined; if (t && !t.el.hidden) { try { t.fit.fit(); this.sendSize(t); } catch { /* aún sin tamaño */ } } }

  show(id: string) {
    this.active = id;
    for (const t of this.tabs.values()) t.el.hidden = t.id !== id;
    this.render(); requestAnimationFrame(() => { this.refit(); this.tabs.get(id)?.term.focus(); });
  }

  async close(id: string) {
    const t = this.tabs.get(id); if (!t) return;
    try { await fetch(`/api/terminals/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${this.token}` } }); } catch { /* ya no existe */ }
    t.ws.close(); t.term.dispose(); t.el.remove(); this.tabs.delete(id);
    if (this.active === id) this.active = [...this.tabs.keys()].at(-1) ?? null;
    if (this.active) this.show(this.active); else this.render();
  }

  private render() {
    this.root.hidden = this.tabs.size === 0;
    this.bar.replaceChildren(...[...this.tabs.values()].map((t) => {
      const b = document.createElement("div"); b.className = "tab" + (t.id === this.active ? " on" : "");
      const l = document.createElement("span"); l.textContent = (t.alive ? "● " : "○ ") + t.title; l.onclick = () => this.show(t.id);
      const x = document.createElement("span"); x.className = "x"; x.textContent = "×"; x.title = "Cerrar y terminar el proceso"; x.onclick = () => void this.close(t.id);
      b.append(l, x); return b;
    }));
    this.onChange();
  }
}
