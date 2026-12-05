import { describe, expect, it } from "vitest";
import { apiLaunch, loadRecent, pushRecent, tabTitle, validateLaunch } from "./launch";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("validateLaunch", () => {
  it("exige cuenta y ruta absoluta (unix, Windows y UNC)", () => {
    expect(validateLaunch("", "/x")).toMatch(/cuenta/);
    expect(validateLaunch("a", "  ")).toMatch(/carpeta/);
    expect(validateLaunch("a", "proyecto")).toMatch(/absoluta/);
    expect(validateLaunch("a", "~/proyecto")).toMatch(/absoluta/);
    for (const ok of ["/Users/x/p", "C:\\Users\\x", "D:/code", "\\\\srv\\share"]) expect(validateLaunch("a", ok)).toBeNull();
  });
});
describe("recientes", () => {
  it("pasa al frente, sin duplicados ni vacías, con tope", () => {
    const st = mem();
    for (let i = 0; i < 12; i++) pushRecent(st, `/p${i}`);
    pushRecent(st, "/p5"); pushRecent(st, "   ");
    const r = loadRecent(st);
    expect(r[0]).toBe("/p5"); expect(r.length).toBe(8); expect(new Set(r).size).toBe(8);
  });
  it("datos corruptos o sin storage no rompen", () => {
    const st = mem(); st.setItem("colmena.recentDirs", "{rota"); expect(loadRecent(st)).toEqual([]);
    st.setItem("colmena.recentDirs", JSON.stringify([1, "/ok", null])); expect(loadRecent(st)).toEqual(["/ok"]);
    expect(loadRecent(null)).toEqual([]); expect(() => pushRecent(null, "/x")).not.toThrow();
  });
  it("título de pestaña: cuenta · carpeta", () => {
    expect(tabTitle({ id: "1", account_id: "trabajo", cwd: "/a/b/api", alive: true })).toBe("trabajo · api");
    expect(tabTitle({ id: "1", account_id: "t", cwd: "C:\\x\\mi app", alive: true })).toBe("t · mi app");
  });
});
describe("apiLaunch", () => {
  const resp = (status: number, body: string) => (async () => new Response(body, { status })) as unknown as typeof fetch;
  it("devuelve el id si el servidor crea el terminal", async () => { expect(await apiLaunch("t", "a", "/x", 80, 24, resp(201, '{"id":"abc"}'))).toEqual({ id: "abc" }); });
  it("traduce 401 a una pista útil y propaga el mensaje del servidor", async () => {
    expect(await apiLaunch("t", "a", "/x", 80, 24, resp(401, ""))).toMatchObject({ error: expect.stringMatching(/token/) });
    expect(await apiLaunch("t", "a", "/x", 80, 24, resp(400, "la carpeta no existe"))).toEqual({ error: "la carpeta no existe" });
  });
  it("red caída: mensaje, sin excepción", async () => {
    const down = (async () => { throw new Error("x"); }) as unknown as typeof fetch;
    expect(await apiLaunch("t", "a", "/x", 80, 24, down)).toMatchObject({ error: expect.stringMatching(/servidor/) });
  });
});
