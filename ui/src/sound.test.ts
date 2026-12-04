import { describe, expect, it, vi } from "vitest";
import { CHIMES, murmurLevel, Sound } from "./sound";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "./settings";

function fakeCtx() {
  const node = () => ({ connect: vi.fn(), start: vi.fn(), stop: vi.fn(), frequency: { value: 0 }, type: "", loop: false, buffer: null as unknown,
    gain: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() } });
  const created: ReturnType<typeof node>[] = [];
  const ctx = { currentTime: 0, sampleRate: 8000, destination: {}, resume: vi.fn(),
    createGain: () => { const n = node(); created.push(n); return n; }, createOscillator: () => { const n = node(); created.push(n); return n; },
    createBiquadFilter: () => node(), createBufferSource: () => node(),
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }) };
  return { ctx: ctx as unknown as AudioContext, created };
}

describe("Sound", () => {
  it("no hace nada (ni falla) antes de activarse", () => {
    const s = new Sound(() => { throw new Error("no debe crear contexto"); });
    expect(() => { s.chime("waiting"); s.click(); s.setMurmur(0.3); }).not.toThrow();
    expect(s.ready).toBe(false);
  });
  it("si el navegador no soporta audio, enable() devuelve false sin explotar", () => {
    expect(new Sound(() => { throw new Error("sin audio"); }).enable()).toBe(false);
  });
  it("cada campanita toca una nota por tono definido", () => {
    const { ctx, created } = fakeCtx(); const s = new Sound(() => ctx);
    expect(s.enable()).toBe(true); const base = created.length;
    s.chime("done");
    const osc = created.slice(base).filter((n) => n.frequency.value > 0);
    expect(osc.length).toBe(CHIMES.done.length);
    expect(osc.every((o) => o.start.mock.calls.length === 1 && o.stop.mock.calls.length === 1)).toBe(true);
  });
  it("el murmullo sube con los agentes activos pero tiene techo", () => {
    expect(murmurLevel(0)).toBe(0); expect(murmurLevel(1)).toBeLessThan(murmurLevel(9)); expect(murmurLevel(10000)).toBeLessThanOrEqual(0.6);
  });
});

describe("settings", () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it("por defecto todo apagado, también con datos corruptos o sin storage", () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    const st = mem(); st.setItem("colmena.settings", "{rota"); expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS);
  });
  it("solo `true` literal activa un ajuste; guarda y recupera", () => {
    const st = mem(); st.setItem("colmena.settings", JSON.stringify({ sound: "true", desktop: 1, ambient: true }));
    expect(loadSettings(st)).toEqual({ sound: false, desktop: false, ambient: true });
    saveSettings(st, { sound: true, desktop: false, ambient: false }); expect(loadSettings(st).sound).toBe(true);
  });
});
