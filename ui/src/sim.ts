// Simulación de la oficina: máquina de estados de cada personaje. Coordenadas locales a su sala (px).
// Sin DOM y con tiempo inyectado: determinista y testeable.
import { geomOf, seatLocal, type Geom, type Poi } from "./geom";
import type { Office, Room } from "./layout";
import { cellOf, findPath, type Pt } from "./nav";
import type { Agent, Status } from "./types";

export type Mode = "entering" | "walk" | "sitting" | "seated" | "standing" | "poi" | "exiting";
type Goal = { k: "seat" } | { k: "poi"; i: number } | { k: "exit" };

export const SPEED = 58, SIT_RATE = 3.2;
const BREAK_AFTER: [number, number] = [18000, 45000];
const POI_DUR: Record<string, [number, number]> = { coffee: [6000, 11000], water: [4000, 7000], sofa: [12000, 25000], window: [6000, 12000], cabinet: [4000, 8000], meeting: [14000, 28000], bath: [5000, 9000] };
const WEIGHT: Record<string, number> = { coffee: 3, water: 2, sofa: 2, window: 2, meeting: 2, bath: 1 };

export interface Actor {
  id: string; roomId: string; x: number; y: number; face: 1 | -1; mode: Mode; path: Pt[]; goal: Goal | null;
  sit: number; sitDepth: number; at: "desk" | "poi" | null; poi: number | null; poiUntil: number;
  status: Status; tool: string | null; statusSince: number; idleSince: number; seatedSince: number; breakAfter: number;
  sleeping: boolean; workingSince: number | null; doneUntil: number; confetti: boolean; walk: number; gone: boolean;
  errand: boolean; errandAfter: number;               // ir al archivero mientras busca (Grep/Glob)
}
export interface Pet { roomId: string; x: number; y: number; face: 1 | -1; path: Pt[]; restUntil: number; walk: number }

export class Sim {
  actors = new Map<string, Actor>();
  pets = new Map<string, Pet>();
  private taken = new Map<string, string>();                         // `${sala}:${poi}` -> actor
  constructor(private rng: () => number = Math.random) {}

  private between = (r: [number, number]) => r[0] + this.rng() * (r[1] - r[0]);

  update(now: number, dt: number, office: Office, agents: Agent[]) {
    const rooms = new Map(office.rooms.map((r) => [r.account.id, r]));
    const ids = new Set(agents.map((a) => a.session_id));
    for (const [id, a] of this.actors) if (!ids.has(id) || a.gone) { this.release(a); this.actors.delete(id); }

    for (const ag of agents) {
      const room = office.roomOf.get(ag.session_id), seat = office.seatOf.get(ag.session_id);
      if (!room || !seat) continue;
      let a = this.actors.get(ag.session_id);
      if (!a) {
        if (ag.status === "ended") continue;                           // no resucitar sesiones ya terminadas
        a = this.spawn(ag, room, now); this.actors.set(ag.session_id, a);
      }
      this.sync(a, ag, now);
      const g = geomOf(room);
      this.think(a, now, g, room, seat);
      this.move(a, dt, now, g, room, seat);
    }
    for (const r of office.rooms) this.stepPet(r, now, dt);
    for (const id of this.pets.keys()) if (!rooms.has(id)) this.pets.delete(id);
  }

  private spawn(ag: Agent, room: Room, now: number): Actor {
    const g = geomOf(room);
    return {
      id: ag.session_id, roomId: room.account.id, x: g.spawn.x, y: g.spawn.y, face: 1, mode: "entering", path: [], goal: { k: "seat" },
      sit: 0, sitDepth: 28, at: null, poi: null, poiUntil: 0, status: ag.status, tool: ag.tool, statusSince: now, idleSince: now,
      seatedSince: now, breakAfter: this.between(BREAK_AFTER), sleeping: false, workingSince: ag.status === "working" ? now : null,
      doneUntil: 0, confetti: false, walk: this.rng() * 10, gone: false, errand: false, errandAfter: 0,
    };
  }

  /** Copia el estado del agente y deriva lo que la animación necesita (turno terminado, confeti, sueño). */
  private sync(a: Actor, ag: Agent, now: number) {
    a.tool = ag.tool;
    if (ag.status === a.status) return;
    if (a.status === "working" && ag.status === "idle") { a.doneUntil = now + 2600; a.confetti = a.workingSince !== null && now - a.workingSince > 20000; }
    if (ag.status === "working") a.workingSince = now; else a.workingSince = null;
    if (ag.status === "idle") { a.idleSince = now; a.breakAfter = this.between(BREAK_AFTER); }
    a.sleeping = false; a.status = ag.status; a.statusSince = now;
  }

  private think(a: Actor, now: number, g: Geom, room: Room, seat: { x: number; y: number }) {
    if (a.status === "ended") { if (a.goal?.k !== "exit" && a.mode !== "exiting") this.goTo(a, { k: "exit" }, g, room, seat); return; }
    const busy = a.status === "working" || a.status === "waiting";
    if (busy) {
      const searching = a.status === "working" && (a.tool === "Grep" || a.tool === "Glob");
      if (a.errand) {
        const done = a.status !== "working" || (a.mode === "poi" && now >= a.poiUntil);
        if (!done) return;
        a.errand = false;
      } else if (searching && a.mode === "seated" && a.at === "desk" && now >= a.errandAfter) {
        const i = g.pois.findIndex((p) => p.kind === "cabinet");
        if (i >= 0 && !this.taken.has(`${a.roomId}:${i}`)) { a.errand = true; a.errandAfter = now + 30000; this.goTo(a, { k: "poi", i }, g, room, seat); return; }
      }
      if (a.goal?.k !== "seat") this.goTo(a, { k: "seat" }, g, room, seat);
      return;
    }
    if (a.mode === "poi" && now >= a.poiUntil) { this.goTo(a, { k: "seat" }, g, room, seat); return; }
    if (a.mode === "seated" && a.at === "desk" && !a.sleeping && now - Math.max(a.idleSince, a.seatedSince) > a.breakAfter) {
      if (this.rng() < 0.25) { a.sleeping = true; return; }              // a veces se duerme en el escritorio
      const i = this.pickPoi(a, g);
      if (i === null) { a.seatedSince = now; return; }
      this.goTo(a, { k: "poi", i }, g, room, seat);
    }
  }

  private pickPoi(a: Actor, g: Geom): number | null {
    const free = g.pois.map((p, i) => ({ p, i })).filter(({ p, i }) => p.kind !== "cabinet" && !this.taken.has(`${a.roomId}:${i}`));
    const total = free.reduce((s, f) => s + (WEIGHT[f.p.kind] ?? 1), 0);
    if (!free.length) return null;
    let r = this.rng() * total;
    for (const f of free) { r -= WEIGHT[f.p.kind] ?? 1; if (r <= 0) return f.i; }
    return free.at(-1)!.i;
  }

  private release(a: Actor) { if (a.poi !== null) { this.taken.delete(`${a.roomId}:${a.poi}`); a.poi = null; } }

  goTo(a: Actor, goal: Goal, g: Geom, room: Room, seat: { x: number; y: number }) {
    this.release(a);
    a.goal = goal; a.sleeping = false;
    if (goal.k === "poi") { a.poi = goal.i; this.taken.set(`${a.roomId}:${goal.i}`, a.id); }
    if (a.mode === "entering" || a.mode === "exiting") return;
    if (a.sit > 0) { a.mode = "standing"; return; }
    this.plan(a, g, room, seat);
  }

  private target(a: Actor, g: Geom, room: Room, seat: { x: number; y: number }): Pt {
    if (a.goal?.k === "poi") return g.pois[a.goal.i]!.at;
    if (a.goal?.k === "exit") return g.door;
    return seatLocal(room, seat).approach;
  }

  private plan(a: Actor, g: Geom, room: Room, seat: { x: number; y: number }) {
    const t = this.target(a, g, room, seat);
    a.path = findPath(g.grid, a, t) ?? [t];                              // sin camino: ir directo (mejor que quedarse trabado)
    a.mode = "walk";
  }

  private step(a: Pt & { face: 1 | -1 }, to: Pt, d: number): boolean {
    const dx = to.x - a.x, dy = to.y - a.y, dist = Math.hypot(dx, dy);
    if (Math.abs(dx) > 0.5) a.face = dx > 0 ? 1 : -1;
    if (dist <= d) { a.x = to.x; a.y = to.y; return true; }
    a.x += (dx / dist) * d; a.y += (dy / dist) * d; return false;
  }

  private move(a: Actor, dt: number, now: number, g: Geom, room: Room, seat: { x: number; y: number }) {
    const d = SPEED * dt;
    switch (a.mode) {
      case "entering": a.walk += dt * 9; if (this.step(a, g.door, d)) this.plan(a, g, room, seat); break;
      case "exiting": a.walk += dt * 9; if (this.step(a, g.spawn, d)) a.gone = true; break;
      case "walk": {
        a.walk += dt * 9;
        const next = a.path[0];
        if (next && this.step(a, next, d)) a.path.shift();
        if (a.path.length === 0) this.arrive(a, now, g, room, seat);
        break;
      }
      case "sitting": a.sit = Math.min(1, a.sit + SIT_RATE * dt); if (a.sit >= 1) { a.mode = a.at === "desk" ? "seated" : "poi"; if (a.mode === "seated") a.seatedSince = now; } break;
      case "standing":
        a.sit = Math.max(0, a.sit - SIT_RATE * dt);
        if (a.sit <= 0) { a.at = null; a.sitDepth = 28; if (a.goal?.k === "exit") { a.mode = "walk"; } this.plan(a, g, room, seat); }
        break;
      case "poi": case "seated": break;
    }
  }

  private arrive(a: Actor, now: number, g: Geom, room: Room, seat: { x: number; y: number }) {
    const goal = a.goal;
    if (goal?.k === "exit") { a.mode = "exiting"; a.x = g.door.x; return; }
    if (goal?.k === "seat") { const t = seatLocal(room, seat).approach; a.x = t.x; a.y = t.y; a.face = 1; a.at = "desk"; a.sitDepth = 28; a.mode = "sitting"; return; }
    if (goal?.k === "poi") {
      const p: Poi = g.pois[goal.i]!; a.x = p.at.x; a.y = p.at.y; a.face = p.face;
      a.poiUntil = now + this.between(POI_DUR[p.kind] ?? [5000, 9000]);
      if (p.sit > 0) { a.at = "poi"; a.sitDepth = p.sit; a.mode = "sitting"; } else a.mode = "poi";
    }
  }

  private stepPet(room: Room, now: number, dt: number) {
    const g = geomOf(room), id = room.account.id;
    let p = this.pets.get(id);
    if (!p) { p = { roomId: id, x: g.door.x + (g.door.x < g.w / 2 ? 24 : -24), y: g.door.y, face: -1, path: [], restUntil: now + 2000, walk: 0 }; this.pets.set(id, p); }
    if (p.path.length) {
      p.walk += dt * 7;
      if (this.step(p, p.path[0]!, 30 * dt)) p.path.shift();
      if (!p.path.length) p.restUntil = now + 4000 + this.rng() * 12000;
    } else if (now >= p.restUntil) {
      for (let k = 0; k < 12; k++) {                                     // un punto cualquiera de la oficina que no esté bloqueado
        const t = { x: 12 + this.rng() * (g.w - 24), y: 12 + this.rng() * (g.h - 24) }, c = cellOf(t);
        if (!g.grid.blocked[c.cy * g.grid.w + c.cx]) { p.path = findPath(g.grid, p, t) ?? []; break; }
      }
      if (!p.path.length) p.restUntil = now + 2000;
    }
  }
}
