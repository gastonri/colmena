import { describe, expect, it } from "vitest";
import { Notifier, projectOf, nameOf } from "./notify";
import type { Agent, Status } from "./types";

const ag = (status: Status, sid = "s1", cwd: string | null = "/w/api"): Agent =>
  ({ session_id: sid, account_id: "trabajo", cwd, status, tool: null, last_event: "", source: "hook" });
const kinds = (n: { kind: string }[]) => n.map((x) => x.kind);

describe("Notifier", () => {
  it("no avisa al ver un agente por primera vez (ni al conectar)", () => {
    const n = new Notifier();
    expect(n.observe(ag("waiting"), 0)).toEqual([]);
  });
  it("avisa cuando pasa a esperar, con cuenta y proyecto", () => {
    const n = new Notifier(); n.observe(ag("working"), 0);
    const out = n.observe(ag("waiting"), 1000);
    expect(kinds(out)).toEqual(["waiting"]);
    expect(out[0]!.text).toBe("[trabajo] api necesita tu input");
  });
  it("avisa 'terminó' solo si el turno fue largo", () => {
    const n = new Notifier({ minTurnMs: 8000 });
    n.observe(ag("idle"), 0); n.observe(ag("working"), 1000);
    expect(n.observe(ag("idle"), 3000)).toEqual([]);                    // turno de 2 s: ruido
    n.observe(ag("working"), 10000);
    expect(kinds(n.observe(ag("idle"), 30000))).toEqual(["done"]);      // turno de 20 s
  });
  it("esperar y luego seguir trabajando no cuenta como turno corto ni largo mal", () => {
    const n = new Notifier(); n.observe(ag("idle"), 0); n.observe(ag("working"), 1000);
    n.observe(ag("waiting"), 2000);
    n.observe(ag("working"), 3000);                                     // te respondieron
    expect(n.observe(ag("idle"), 4000)).toEqual([]);                    // desde 3000: 1 s
  });
  it("no repite el mismo aviso dentro de la ventana anti-rebote", () => {
    const n = new Notifier({ dedupeMs: 4000 }); n.observe(ag("working"), 0);
    expect(kinds(n.observe(ag("waiting"), 1000))).toEqual(["waiting"]);
    n.observe(ag("working"), 1500);
    expect(n.observe(ag("waiting"), 2000)).toEqual([]);                 // rebote de 1 s
    n.observe(ag("working"), 9000);
    expect(kinds(n.observe(ag("waiting"), 10000))).toEqual(["waiting"]);
  });
  it("recuerda una sola vez a quien lleva mucho esperando; se rearma si vuelve a esperar", () => {
    const n = new Notifier({ remindAfterMs: 60000 }); n.observe(ag("working"), 0); n.observe(ag("waiting"), 1000);
    expect(n.tick(30000)).toEqual([]);
    expect(kinds(n.tick(61001))).toEqual(["reminder"]);
    expect(n.tick(120000)).toEqual([]);
    expect(n.waitingCount()).toBe(1);
  });
  it("un agente terminado se olvida y no recibe recordatorios", () => {
    const n = new Notifier(); n.observe(ag("working"), 0); n.observe(ag("waiting"), 1000); n.observe(ag("ended"), 2000);
    expect(n.tick(10 ** 7)).toEqual([]); expect(n.waitingCount()).toBe(0);
  });
  it("proyecto: último tramo de la ruta (también Windows) o id corto", () => {
    expect(projectOf(ag("idle", "abcdef123", "C:\\Users\\x\\mi-app"))).toBe("mi-app");
    expect(projectOf(ag("idle", "abcdef123", null))).toBe("abcdef");
    expect(nameOf({ ...ag("idle", "abcdef123", "/x/mi-app"), title: "Arreglar login" })).toBe("Arreglar login");
    expect(nameOf({ ...ag("idle", "abcdef123", "/x/mi-app"), title: "  " })).toBe("mi-app");
  });
});
