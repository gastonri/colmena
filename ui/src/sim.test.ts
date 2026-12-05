import { describe, expect, it } from "vitest";
import { geomOf } from "./geom";
import { layoutOffice } from "./layout";
import { Sim } from "./sim";
import type { Account, Agent, Status } from "./types";

const accounts: Account[] = ["personal", "trabajo"].map((id) => ({ id, name: id, config_dir: "/" + id, color: "#fff" }));
const ag = (sid: string, account: string, status: Status = "idle", tool: string | null = null): Agent =>
  ({ session_id: sid, account_id: account, cwd: "/p", status, tool, last_event: "", source: "hook" });
// rng fijo y determinista
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]!; };

function world(agents: Agent[]) {
  const order = new Map(agents.map((a, i) => [a.session_id, i]));
  return layoutOffice(accounts, agents, order);
}
function run(sim: Sim, agents: Agent[], from: number, secs: number, onTick?: (t: number) => void) {
  let t = from; const dt = 0.05;
  for (let i = 0; i < secs / dt; i++) { t += dt * 1000; sim.update(t, dt, world(agents), agents); onTick?.(t); }
  return t;
}

describe("Sim", () => {
  it("un agente nuevo entra por la puerta y termina sentado en su escritorio", () => {
    const sim = new Sim(seq(0.5)), agents = [ag("a", "trabajo", "working", "Edit")];
    sim.update(0, 0.05, world(agents), agents);
    const a = sim.actors.get("a")!;
    expect(a.mode).toBe("entering");
    const room = world(agents).rooms.find((r) => r.account.id === "trabajo")!;
    const g0 = geomOf(room);
    expect(a.x < 0 || a.x > g0.w).toBe(true);                          // arranca afuera, junto a la entrada
    run(sim, agents, 0, 20);
    expect(sim.actors.get("a")!.mode).toBe("seated");
    expect(sim.actors.get("a")!.at).toBe("desk");
  });

  it("no cruza paredes ni escritorios mientras camina", () => {
    const sim = new Sim(seq(0.3, 0.7)), agents = [ag("a", "trabajo", "working"), ag("b", "trabajo", "working"), ag("c", "trabajo", "working")];
    const room = world(agents).rooms.find((r) => r.account.id === "trabajo")!, g = geomOf(room);
    run(sim, agents, 0, 25, () => {
      for (const a of sim.actors.values()) {
        if (a.mode !== "walk") continue;
        const cx = Math.floor(a.x / 8), cy = Math.floor(a.y / 8);
        expect(g.grid.blocked[cy * g.grid.w + cx], `${a.x},${a.y}`).toBe(0);
      }
    });
    expect([...sim.actors.values()].every((a) => a.mode === "seated")).toBe(true);
  });

  it("libre por un rato: se levanta a un descanso, y al volver el trabajo regresa al escritorio", () => {
    const sim = new Sim(seq(0.9)), agents = [ag("a", "personal", "working")];   // 0.9: nunca "se duerme" (< 0.25), siempre elige descanso
    let t = run(sim, agents, 0, 12);
    expect(sim.actors.get("a")!.mode).toBe("seated");
    agents[0] = ag("a", "personal", "idle");
    let seenBreak = false;
    t = run(sim, agents, t, 80, () => { const m = sim.actors.get("a")!; if (m.mode === "poi" || (m.goal?.k === "poi" && m.mode === "walk")) seenBreak = true; });
    expect(seenBreak).toBe(true);
    agents[0] = ag("a", "personal", "working", "Bash");
    run(sim, agents, t, 20);
    const a = sim.actors.get("a")!;
    expect([a.mode, a.at]).toEqual(["seated", "desk"]);
    expect(a.poi).toBeNull();                                           // liberó el punto de interés
  });

  it("a lo largo del tiempo van a la cocina, se sientan a reuniones y entran al baño (y vuelven)", () => {
    const visited = new Set<string>();
    for (const seed0 of [1, 2, 3, 99, 12345]) {                          // varias semillas: el azar de una sola puede no pasar por todos
      let seed = seed0;
      const lcg = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
      const sim = new Sim(lcg), agents = ["a", "b", "c", "d"].map((id) => ag(id, "personal", "idle"));
      const g = geomOf(world(agents).rooms.find((r) => r.account.id === "personal")!);
      run(sim, agents, 0, 600, () => {
        for (const x of sim.actors.values()) if (x.mode === "poi" && x.poi !== null) visited.add(g.pois[x.poi]!.kind);
      });
    }
    for (const k of ["coffee", "meeting", "bath"]) expect(visited.has(k as never), `nunca fue a ${k}: ${[...visited]}`).toBe(true);
  });

  it("dos agentes nunca ocupan el mismo punto de interés", () => {
    const sim = new Sim(seq(0.9, 0.5, 0.2, 0.7, 0.4)), agents = [ag("a", "personal", "idle"), ag("b", "personal", "idle"), ag("c", "personal", "idle")];
    run(sim, agents, 0, 120, () => {
      const used = [...sim.actors.values()].filter((x) => x.poi !== null).map((x) => x.poi);
      expect(new Set(used).size).toBe(used.length);
    });
  });

  it("al terminar la sesión se levanta, sale por la puerta y desaparece", () => {
    const sim = new Sim(seq(0.5)), agents = [ag("a", "trabajo", "working")];
    let t = run(sim, agents, 0, 12);
    agents[0] = ag("a", "trabajo", "ended");
    let exited = false;
    t = run(sim, agents, t, 15, () => { if (sim.actors.get("a")?.mode === "exiting") exited = true; });
    expect(exited).toBe(true);
    expect(sim.actors.has("a")).toBe(false);
    run(sim, agents, t, 3);
    expect(sim.actors.has("a")).toBe(false);                            // un agente ya terminado no reaparece
  });

  it("un turno largo deja confeti; uno corto no", () => {
    const sim = new Sim(seq(0.5)), agents = [ag("a", "personal", "working")];
    let t = run(sim, agents, 0, 5);
    t = run(sim, agents, t, 25);
    agents[0] = ag("a", "personal", "idle"); sim.update(t + 50, 0.05, world(agents), agents);
    expect(sim.actors.get("a")!.confetti).toBe(true);
    agents[0] = ag("a", "personal", "working"); sim.update(t + 100, 0.05, world(agents), agents);
    agents[0] = ag("a", "personal", "idle"); sim.update(t + 3000, 0.05, world(agents), agents);
    expect(sim.actors.get("a")!.confetti).toBe(false);
  });

  it("cuando algo lo llama (espera/trabajo) interrumpe el sueño", () => {
    const sim = new Sim(seq(0.1)), agents = [ag("a", "personal", "idle")];
    let t = run(sim, agents, 0, 70);
    expect(sim.actors.get("a")!.sleeping || sim.actors.get("a")!.mode !== "seated").toBe(true);
    agents[0] = ag("a", "personal", "waiting"); t = run(sim, agents, t, 15);
    expect(sim.actors.get("a")!.sleeping).toBe(false);
    expect(sim.actors.get("a")!.mode).toBe("seated");
  });

  it("buscando (Grep) va al archivero una vez y vuelve a su escritorio", () => {
    const sim = new Sim(seq(0.5)), agents = [ag("a", "personal", "working", "Edit")];
    let t = run(sim, agents, 0, 12);
    agents[0] = ag("a", "personal", "working", "Grep");
    let atCabinet = false;
    t = run(sim, agents, t, 30, () => { const a = sim.actors.get("a")!; if (a.errand && a.mode === "poi") atCabinet = true; });
    expect(atCabinet).toBe(true);
    agents[0] = ag("a", "personal", "working", "Edit");
    run(sim, agents, t, 20);
    const a = sim.actors.get("a")!;
    expect([a.mode, a.at, a.errand]).toEqual(["seated", "desk", false]);
  });
});
