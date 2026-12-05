import { describe, expect, it } from "vitest";
import { buildPlan, COLS, SHAPES, shapeOf } from "./plan";

describe("buildPlan", () => {
  for (let shape = 0; shape < SHAPES; shape++) for (const rows of [1, 2, 3, 5]) {
    it(`forma ${shape}, ${rows} fila(s): zonas sin solaparse, puestos en el sector de escritorios y las cuatro zonas presentes`, () => {
      const p = buildPlan(shape, rows);
      expect(p.zones.map((z) => z.kind).sort()).toEqual(["bath", "desks", "kitchen", "meeting"]);
      for (const a of p.zones) for (const b of p.zones) if (a !== b) {
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap, `${a.kind}/${b.kind}`).toBe(false);
      }
      const d = p.zones.find((z) => z.kind === "desks")!;
      expect(p.seats.length).toBe(rows * COLS);
      for (const s of p.seats) expect(s.x >= d.x && s.x + 4 <= d.x + d.w && s.y >= d.y && s.y + 5 <= d.y + d.h).toBe(true);
      expect(p.w).toBeGreaterThanOrEqual(14);
    });
  }
  it("las formas son distintas entre sí", () => {
    const sig = (s: number) => JSON.stringify(buildPlan(s, 2).zones);
    expect(new Set([0, 1, 2].map(sig)).size).toBe(3);
  });
  it("shapeOf reparte por índice y acepta cualquier entero", () => {
    expect([0, 1, 2, 3, 4].map(shapeOf)).toEqual([0, 1, 2, 0, 1]);
    expect(shapeOf(-1)).toBe(2);
  });
});
