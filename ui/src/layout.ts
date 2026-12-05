// Distribución pura de la oficina: sin DOM, testeable. Unidades = tiles de 16 px.
import { buildPlan, COLS, shapeOf } from "./plan";
import type { Account, Agent } from "./types";

export { COLS };
export const UNKNOWN = "__unknown";
export const ROOMS_PER_ROW = 2;
export const GAP = 6;           // calle entre edificios (la placita cabe justo)
export const EDGE = 4;          // margen a los lados: lleva la calle exterior por donde llegan los personajes

export interface Seat { x: number; y: number }          // esquina del puesto (tiles, absolutos)
/** `shape` y `rows` identifican el plano (ver plan.ts); `w`/`h` son los de toda su silueta, en tiles. */
export interface Room { account: Account; x: number; y: number; w: number; h: number; seats: Seat[]; shape: number; rows: number }
export interface Office { rooms: Room[]; w: number; h: number; seatOf: Map<string, Seat>; roomOf: Map<string, Room> }

export function accountsWithUnknown(accounts: Account[], agents: Iterable<Agent>): Account[] {
  const known = new Set(accounts.map((a) => a.id));
  for (const a of agents) if (!a.account_id || !known.has(a.account_id)) {
    return [...accounts, { id: UNKNOWN, name: "sin cuenta", config_dir: "", color: "#8a8f9c" }];
  }
  return accounts;
}

/** `order`: orden de llegada de cada sesión; fija el puesto para que nadie salte de lugar. */
export function layoutOffice(accounts: Account[], agents: Agent[], order: Map<string, number>): Office {
  const accs = accountsWithUnknown(accounts, agents);
  const idOf = (a: Agent) => (a.account_id && accs.some((x) => x.id === a.account_id) ? a.account_id : UNKNOWN);
  const per = new Map<string, Agent[]>(accs.map((a) => [a.id, []]));
  for (const ag of agents) per.get(idOf(ag))!.push(ag);
  for (const list of per.values()) list.sort((a, b) => (order.get(a.session_id) ?? 0) - (order.get(b.session_id) ?? 0));

  const rooms: Room[] = [];
  const seatOf = new Map<string, Seat>();
  const roomOf = new Map<string, Room>();
  let cx = EDGE, cy = 0, rowH = 0, col = 0, maxW = 0;
  for (const [index, account] of accs.entries()) {
    const list = per.get(account.id)!;
    const n = Math.max(list.length, COLS);                 // la sala nunca queda más chica que una fila
    const rows = Math.ceil(n / COLS);
    const shape = shapeOf(index);
    const plan = buildPlan(shape, rows);
    const { w, h } = plan;
    const seats: Seat[] = plan.seats.map((s) => ({ x: cx + s.x, y: cy + s.y }));
    const room: Room = { account, x: cx, y: cy, w, h, seats, shape, rows };
    list.forEach((ag, i) => { seatOf.set(ag.session_id, seats[i]!); roomOf.set(ag.session_id, room); });
    rooms.push(room);
    rowH = Math.max(rowH, h);
    maxW = Math.max(maxW, cx + w);
    if (++col === ROOMS_PER_ROW) { col = 0; cx = EDGE; cy += rowH + GAP; rowH = 0; } else cx += w + GAP;
  }
  const h = rooms.reduce((m, r) => Math.max(m, r.y + r.h), 0);
  const alone = rooms.length === 1;                       // una sola sala: deja sitio a su derecha para una placita propia
  return { rooms, w: maxW + EDGE + (alone ? GAP : 0), h, seatOf, roomOf };
}
