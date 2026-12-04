import { describe, expect, it } from "vitest";
import { clockFromHour, clockText, daylight, nightAlpha, skyColor } from "./ambient";
import { isThinking, poseFor, screenFor, urgency } from "./activity";

describe("ambient", () => {
  it("noche, día y transiciones", () => {
    expect(daylight(3)).toBe(0); expect(daylight(13)).toBe(1); expect(daylight(23)).toBe(0);
    expect(daylight(7)).toBeGreaterThan(0.3); expect(daylight(7)).toBeLessThan(0.7);
    expect(nightAlpha(13)).toBe(0); expect(nightAlpha(2)).toBeGreaterThan(0.4);
    expect(daylight(-1)).toBe(daylight(23));                        // horas fuera de rango no rompen
    expect(skyColor(13)).not.toBe(skyColor(2));
  });
  it("reloj desde hora decimal", () => { expect(clockFromHour(14.5)).toBe("14:30"); expect(clockFromHour(-0.25)).toBe("23:45"); expect(clockFromHour(7.083)).toBe("07:04"); });
  it("reloj con ceros", () => { expect(clockText(new Date(2026, 0, 1, 7, 5))).toBe("07:05"); });
});

describe("activity", () => {
  it("la pantalla refleja la herramienta", () => {
    expect(screenFor("working", "Bash", false)).toBe("term");
    expect(screenFor("working", "Edit", false)).toBe("code");
    expect(screenFor("working", "Read", false)).toBe("read");
    expect(screenFor("working", "WebFetch", false)).toBe("web");
    expect(screenFor("working", null, false)).toBe("dim");
    expect(screenFor("waiting", "Bash", false)).toBe("alert");
    expect(screenFor("idle", null, true)).toBe("off");
  });
  it("teclea solo si hay herramienta que escribe", () => {
    expect(["typeA", "typeB"]).toContain(poseFor("working", "Edit", false, 0));
    expect(poseFor("working", "Read", false, 0)).toBe("idle");
    expect(poseFor("waiting", null, false, 0)).toBe("wave");
    expect(poseFor("idle", null, true, 0)).toBe("sleep");
  });
  it("pensando = trabajando sin herramienta; urgencia acotada", () => {
    expect(isThinking("working", null)).toBe(true); expect(isThinking("idle", null)).toBe(false);
    expect(urgency(-5)).toBe(0); expect(urgency(15000)).toBe(0.5); expect(urgency(1e9)).toBe(1);
  });
});
