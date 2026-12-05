// Política de avisos: cuándo vale la pena interrumpirte. Pura: tiempo inyectado, sin DOM ni audio.
import type { Agent, Status } from "./types";

export type NoticeKind = "waiting" | "done" | "reminder";
export interface Notice { kind: NoticeKind; session_id: string; account_id: string | null; project: string; text: string }

interface Seen { status: Status; since: number; workingSince: number | null; last: Partial<Record<NoticeKind, number>>; reminded: boolean; agent: Agent }
export interface NotifyOpts { minTurnMs: number; remindAfterMs: number; dedupeMs: number }
const DEFAULTS: NotifyOpts = { minTurnMs: 8000, remindAfterMs: 60000, dedupeMs: 4000 };

/** Nombre para mostrar: el de la sesión (/rename o título automático), si no la carpeta, si no el id corto. */
export const nameOf = (a: Agent) => a.title?.trim() || projectOf(a);
export const projectOf = (a: Agent) => (a.cwd ? a.cwd.split(/[\\/]/).filter(Boolean).pop() ?? "" : "") || a.session_id.slice(0, 6);

function notice(kind: NoticeKind, a: Agent): Notice {
  const project = projectOf(a), who = a.account_id ? `[${a.account_id}] ` : "";
  const text = kind === "done" ? `${who}${project} terminó` : kind === "reminder" ? `${who}${project} sigue esperándote` : `${who}${project} necesita tu input`;
  return { kind, session_id: a.session_id, account_id: a.account_id, project, text };
}

export class Notifier {
  private seen = new Map<string, Seen>();
  private o: NotifyOpts;
  constructor(opts: Partial<NotifyOpts> = {}) { this.o = { ...DEFAULTS, ...opts }; }

  /** Llamar con cada actualización de un agente. Devuelve los avisos que corresponden. */
  observe(a: Agent, now: number): Notice[] {
    const prev = this.seen.get(a.session_id);
    if (a.status === "ended") { this.seen.delete(a.session_id); return []; }
    if (!prev) {                                                     // primera vez que lo vemos (p. ej. al conectar): sin avisos
      this.seen.set(a.session_id, { status: a.status, since: now, workingSince: a.status === "working" ? now : null, last: {}, reminded: false, agent: a });
      return [];
    }
    prev.agent = a;
    if (a.status === prev.status) return [];
    const out: Notice[] = [];
    const fire = (k: NoticeKind) => {
      const t = prev.last[k];
      if (t !== undefined && now - t < this.o.dedupeMs) return;
      prev.last[k] = now; out.push(notice(k, a));
    };
    if (a.status === "waiting") fire("waiting");
    if (a.status === "idle" && prev.status === "working" && prev.workingSince !== null && now - prev.workingSince >= this.o.minTurnMs) fire("done");
    prev.workingSince = a.status === "working" ? now : null;      // un turno cuenta desde que (re)empieza a trabajar
    prev.status = a.status; prev.since = now; prev.reminded = false;
    return out;
  }

  /** Llamar periódicamente: recuerda una sola vez a quien lleva mucho esperando. */
  tick(now: number): Notice[] {
    const out: Notice[] = [];
    for (const s of this.seen.values()) {
      if (s.status === "waiting" && !s.reminded && now - s.since >= this.o.remindAfterMs) { s.reminded = true; out.push(notice("reminder", s.agent)); }
    }
    return out;
  }

  waitingCount(): number { let n = 0; for (const s of this.seen.values()) if (s.status === "waiting") n++; return n; }
}
