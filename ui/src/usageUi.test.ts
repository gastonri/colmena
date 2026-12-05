import { describe, expect, it } from "vitest";
import { barColor, clampPct, limitText, resetsIn } from "./usageUi";

describe("usageUi", () => {
  it("el color escala con la presión", () => {
    expect([10, 60, 80, 95].map(barColor)).toEqual(["#7bd88f", "#e8d44d", "#f59e4f", "#f27b8a"]);
  });
  it("acota porcentajes raros", () => { expect([clampPct(-5), clampPct(250), clampPct(NaN), clampPct(42)]).toEqual([0, 100, 0, 42]); });
  it("tiempo hasta el reinicio, en la unidad útil", () => {
    expect(resetsIn(1000 + 35 * 60, 1000)).toBe("en 35m");
    expect(resetsIn(1000 + 2 * 3600 + 10 * 60, 1000)).toBe("en 2h 10m");
    expect(resetsIn(1000 + 3 * 86400 + 4 * 3600, 1000)).toBe("en 3d 4h");
    expect(resetsIn(900, 1000)).toBe("ya"); expect(resetsIn(null, 1000)).toBe(""); expect(resetsIn(1010, 1000)).toBe("en 1m");
  });
  it("texto de límite, con o sin reinicio conocido", () => {
    expect(limitText("5h", { used_percentage: 42.4, resets_at: 1000 + 600 }, 1000)).toBe("5h 42% · en 10m");
    expect(limitText("7d", { used_percentage: 18, resets_at: null }, 1000)).toBe("7d 18%");
    expect(limitText("5h", undefined, 1000)).toBe("");
  });
});
