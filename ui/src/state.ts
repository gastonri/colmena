import type { Account, Agent, ServerMsg, Usage } from "./types";

/** Cuánto se conserva un agente terminado: alcanza para que se levante y salga por la puerta. */
export const ENDED_LINGER_MS = 20000;

export class State {
  accounts: Account[] = [];
  agents = new Map<string, Agent>();
  order = new Map<string, number>();       // orden de llegada: fija el puesto
  endedAt = new Map<string, number>();
  usage: Usage = { limits: {}, context: {} };
  private next = 0;
  version = 0;                              // sube en cada cambio: evita re-armar el panel si nada cambió

  apply(m: ServerMsg, now = Date.now()) {
    if (m.type === "usage") { this.usage = m.usage; this.version++; return; }
    if (m.type === "snapshot") {
      this.accounts = m.accounts;
      if (m.usage) this.usage = m.usage;
      this.agents.clear();
      for (const a of m.agents) {
        this.put(a, now);
        // Ya terminados al conectar: no tienen nada que animar, no ocupan puesto.
        if (a.status === "ended") this.endedAt.set(a.session_id, now - ENDED_LINGER_MS);
      }
    } else this.put(m.agent, now);
    this.version++;
  }

  private put(a: Agent, now: number) {
    if (!this.order.has(a.session_id)) this.order.set(a.session_id, this.next++);
    if (a.status === "ended") { if (!this.endedAt.has(a.session_id)) this.endedAt.set(a.session_id, now); }
    else this.endedAt.delete(a.session_id);   // una sesión reanudada vuelve a la vida
    this.agents.set(a.session_id, a);
  }

  /** Los terminados se quedan un rato (atenuados) y luego salen de la oficina. */
  visible(now: number): Agent[] {
    return [...this.agents.values()].filter((a) => {
      const t = this.endedAt.get(a.session_id);
      return t === undefined || now - t < ENDED_LINGER_MS;
    });
  }
}
