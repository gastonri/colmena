import { describe, expect, it } from "vitest";
import { blockRect, costRect, findPath, makeGrid } from "./nav";

describe("findPath", () => {
  it("rodea un obstáculo", () => {
    const g = makeGrid(10, 10); blockRect(g, 24, 0, 8, 64);        // pared vertical en la columna 3, con hueco abajo
    const p = findPath(g, { x: 4, y: 4 }, { x: 60, y: 4 })!;
    expect(p.length).toBeGreaterThan(8);
    expect(p.some((q) => Math.floor(q.x / 8) === 3 && Math.floor(q.y / 8) < 8)).toBe(false);
    expect(p.at(-1)).toEqual({ x: 60, y: 4 });
  });
  it("devuelve null si no hay camino", () => {
    const g = makeGrid(6, 6); blockRect(g, 24, 0, 8, 48);
    expect(findPath(g, { x: 4, y: 4 }, { x: 44, y: 4 })).toBeNull();
  });
  it("meta e inicio bloqueados siguen siendo válidos", () => {
    const g = makeGrid(6, 6); blockRect(g, 40, 4, 8, 8);
    expect(findPath(g, { x: 4, y: 4 }, { x: 44, y: 8 })).not.toBeNull();
  });
  it("prefiere evitar celdas caras", () => {
    const g = makeGrid(8, 3); costRect(g, 16, 8, 32, 8, 50);          // franja central cara
    const p = findPath(g, { x: 4, y: 12 }, { x: 60, y: 12 })!;
    expect(p.some((q) => Math.floor(q.y / 8) === 1 && q.x > 16 && q.x < 48)).toBe(false);
  });
  it("misma celda = camino vacío", () => {
    expect(findPath(makeGrid(4, 4), { x: 3, y: 3 }, { x: 5, y: 5 })).toEqual([]);
  });
});
