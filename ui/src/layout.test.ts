import { describe, expect, it } from "vitest";
import { COLS, layoutOffice, UNKNOWN } from "./layout";
import type { Account, Agent } from "./types";

const acc = (id: string): Account => ({ id, name: id, config_dir: "/" + id, color: "#fff" });
const ag = (sid: string, account: string | null): Agent =>
  ({ session_id: sid, account_id: account, cwd: null, status: "idle", tool: null, last_event: "", source: "hook" });

describe("layoutOffice", () => {
  const accounts = [acc("personal"), acc("trabajo"), acc("cliente")];

  it("una sala por cuenta, aunque esté vacía", () => {
    const o = layoutOffice(accounts, [], new Map());
    expect(o.rooms.map((r) => r.account.id)).toEqual(["personal", "trabajo", "cliente"]);
    expect(o.rooms.every((r) => r.seats.length === COLS)).toBe(true);
  });

  it("cada agente cae en la sala de SU cuenta, sin puestos repetidos", () => {
    const agents = [ag("a", "trabajo"), ag("b", "trabajo"), ag("c", "cliente")];
    const o = layoutOffice(accounts, agents, new Map([["a", 0], ["b", 1], ["c", 2]]));
    const inRoom = (sid: string) => o.rooms.find((r) => r.seats.includes(o.seatOf.get(sid)!))!.account.id;
    expect([inRoom("a"), inRoom("b"), inRoom("c")]).toEqual(["trabajo", "trabajo", "cliente"]);
    const seats = [...o.seatOf.values()].map((s) => `${s.x},${s.y}`);
    expect(new Set(seats).size).toBe(seats.length);
  });

  it("el puesto sigue el orden de llegada, no el orden del arreglo", () => {
    const order = new Map([["x", 0], ["y", 1]]);
    const o1 = layoutOffice(accounts, [ag("x", "personal"), ag("y", "personal")], order);
    const o2 = layoutOffice(accounts, [ag("y", "personal"), ag("x", "personal")], order);
    expect(o1.seatOf.get("x")).toEqual(o2.seatOf.get("x"));
    expect(o1.seatOf.get("y")).toEqual(o2.seatOf.get("y"));
  });

  it("la sala crece con más de una fila de agentes", () => {
    const many = Array.from({ length: 7 }, (_, i) => ag("s" + i, "personal"));
    const o = layoutOffice(accounts, many, new Map(many.map((a, i) => [a.session_id, i])));
    expect(o.rooms[0]!.seats.length).toBe(9);
    expect(o.rooms[0]!.h).toBeGreaterThan(o.rooms[1]!.h);
  });

  it("agentes sin cuenta o con cuenta desconocida van a una sala aparte", () => {
    const o = layoutOffice(accounts, [ag("z", null), ag("w", "borrada")], new Map([["z", 0], ["w", 1]]));
    expect(o.rooms.at(-1)!.account.id).toBe(UNKNOWN);
    expect(o.seatOf.has("z") && o.seatOf.has("w")).toBe(true);
  });
});
