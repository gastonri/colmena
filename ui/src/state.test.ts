import { describe, expect, it } from "vitest";
import { ENDED_LINGER_MS, State } from "./state";
import type { Agent } from "./types";

const ag = (sid: string, status: Agent["status"]): Agent => ({ session_id: sid, account_id: "a", cwd: null, status, tool: null, last_event: "", source: "hook" });

describe("State", () => {
  it("un agente que termina en vivo se queda un rato y luego sale", () => {
    const s = new State(); s.apply({ type: "agent", agent: ag("x", "working") }, 0);
    s.apply({ type: "agent", agent: ag("x", "ended") }, 1000);
    expect(s.visible(1000 + ENDED_LINGER_MS - 1).length).toBe(1);
    expect(s.visible(1000 + ENDED_LINGER_MS + 1).length).toBe(0);
  });
  it("los ya terminados al conectar no ocupan puesto", () => {
    const s = new State(); s.apply({ type: "snapshot", accounts: [], agents: [ag("old", "ended"), ag("live", "idle")] }, 5000);
    expect(s.visible(5000).map((a) => a.session_id)).toEqual(["live"]);
  });
  it("una sesión reanudada vuelve a la vida", () => {
    const s = new State(); s.apply({ type: "agent", agent: ag("x", "ended") }, 0);
    s.apply({ type: "agent", agent: ag("x", "working") }, 500);
    expect(s.visible(10 ** 7).length).toBe(1);
  });
});
