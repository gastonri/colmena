import { describe, expect, it } from "vitest";
import { look } from "./art";

describe("look", () => {
  it("siempre devuelve colores válidos, para cualquier id (incluidos hashes con bit alto)", () => {
    for (let i = 0; i < 5000; i++) {
      const l = look(`session-${i}-${(i * 2654435761) >>> 0}`);
      expect(l.hair).toMatch(/^#[0-9a-f]{6}$/);
      expect(l.skin).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
  it("es estable para la misma sesión", () => {
    expect(look("abc")).toEqual(look("abc"));
  });
});
