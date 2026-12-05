import { describe, expect, it } from "vitest";
import { roomGeom, SEAT_REL } from "./geom";
import { cellOf, findPath } from "./nav";
import { buildPlan, SHAPES } from "./plan";
import { TILE } from "./art";

describe("roomGeom: se puede llegar a todo desde la entrada", () => {
  for (let shape = 0; shape < SHAPES; shape++) for (const rows of [1, 2, 3, 5]) {
    it(`forma ${shape}, ${rows} fila(s)`, () => {
      const g = roomGeom(shape, rows), plan = buildPlan(shape, rows);
      const free = (p: { x: number; y: number }) => { const c = cellOf(p); return !g.grid.blocked[c.cy * g.grid.w + c.cx]; };
      const targets = [
        ...g.pois.map((p) => ({ name: p.kind, at: p.at })),
        ...plan.seats.map((s, i) => ({ name: `puesto ${i}`, at: { x: s.x * TILE + SEAT_REL.approachX, y: s.y * TILE + SEAT_REL.approachY } })),
      ];
      expect(free(g.door), "la puerta no puede estar bloqueada").toBe(true);
      for (const t of targets) {
        expect(free(t.at), `${t.name} en (${t.at.x},${t.at.y}) cae en una celda bloqueada`).toBe(true);
        const path = findPath(g.grid, g.door, t.at);
        expect(path, `${t.name} inalcanzable`).not.toBeNull();
        for (const c of path!) expect(free(c)).toBe(true);
      }
      const kinds = new Set(g.pois.map((p) => p.kind));
      for (const k of ["coffee", "water", "sofa", "meeting", "bath", "cabinet", "window"]) expect(kinds.has(k as never), `falta ${k}`).toBe(true);
    });
  }
});
