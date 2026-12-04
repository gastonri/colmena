// Distribución pura de la oficina: sin DOM, testeable. Unidades = tiles de 16 px.
import type { Account, Agent } from "./types";

export const UNKNOWN = "__unknown";
export const COLS = 3;          // puestos por fila dentro de una sala
export const SEAT_W = 4;        // ancho de un puesto en tiles
export const SEAT_H = 5;        // alto de un puesto en tiles
export const ROOM_PAD = 1;
export const WALL_H = 2;        // pared superior de cada sala
export const ROOMS_PER_ROW = 2;
export const GAP = 3;
export const LOUNGE_H = 4;      // franja inferior con cafetera, sillón, etc.

export interface Seat { x: number; y: number }          // esquina del puesto (tiles)
export interface Room { account: Account; x: number; y: number; w: number; h: number; seats: Seat[] }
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
  let cx = 0, cy = 0, rowH = 0, col = 0, maxW = 0;
  for (const account of accs) {
    const list = per.get(account.id)!;
    const n = Math.max(list.length, COLS);                 // la sala nunca queda más chica que una fila
    const rows = Math.ceil(n / COLS);
    const w = ROOM_PAD * 2 + COLS * SEAT_W;
    const h = WALL_H + ROOM_PAD + rows * SEAT_H + LOUNGE_H;
    const seats: Seat[] = [];
    for (let i = 0; i < rows * COLS; i++) {
      seats.push({ x: cx + ROOM_PAD + (i % COLS) * SEAT_W, y: cy + WALL_H + ROOM_PAD + Math.floor(i / COLS) * SEAT_H });
    }
    const room: Room = { account, x: cx, y: cy, w, h, seats };
    list.forEach((ag, i) => { seatOf.set(ag.session_id, seats[i]!); roomOf.set(ag.session_id, room); });
    rooms.push(room);
    rowH = Math.max(rowH, h);
    maxW = Math.max(maxW, cx + w);
    if (++col === ROOMS_PER_ROW) { col = 0; cx = 0; cy += rowH + GAP; rowH = 0; } else cx += w + GAP;
  }
  const h = rooms.reduce((m, r) => Math.max(m, r.y + r.h), 0);
  return { rooms, w: maxW, h, seatOf, roomOf };
}
