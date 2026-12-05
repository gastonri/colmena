import { describe, expect, it } from "vitest";
import { buildSuggestions, filterDirs, joinPath, splitTyped, type DirListing } from "./dirs";

const l = (path: string, dirs: string[], parent: string | null = "/"): DirListing => ({ path, parent, home: "/Users/x", dirs, truncated: false });

describe("dirs", () => {
  it("separa carpeta y prefijo", () => {
    expect(splitTyped("/Users/x/pro")).toEqual({ dir: "/Users/x/", prefix: "pro" });
    expect(splitTyped("/Users/x/")).toEqual({ dir: "/Users/x/", prefix: "" });
    expect(splitTyped("/Us")).toEqual({ dir: "/", prefix: "Us" });
    expect(splitTyped("pro")).toEqual({ dir: "", prefix: "pro" });
    expect(splitTyped("~")).toEqual({ dir: "~", prefix: "" });
    expect(splitTyped("C:\\Users\\x\\pr")).toEqual({ dir: "C:\\Users\\x\\", prefix: "pr" });
  });
  it("une rutas con el separador correcto", () => {
    expect(joinPath("/Users/x", "a")).toBe("/Users/x/a");
    expect(joinPath("/", "a")).toBe("/a");
    expect(joinPath("C:\\Users", "a")).toBe("C:\\Users\\a");
  });
  it("filtra sin distinguir mayúsculas", () => {
    expect(filterDirs(["Alfa", "beta", "alto"], "al")).toEqual(["Alfa", "alto"]);
  });
  it("sugerencias: recientes primero si está vacío, '..' y subcarpetas con barra final", () => {
    const s = buildSuggestions("", l("/Users/x", ["app", "docs"], "/Users"), ["/Users/x/app"]);
    expect(s.map((x) => x.kind)).toEqual(["recent", "up", "dir", "dir"]);
    expect(s[2]?.value).toBe("/Users/x/app/");
    const t = buildSuggestions("/Users/x/d", l("/Users/x", ["app", "docs"], "/Users"), ["/otra"]);
    expect(t.map((x) => x.label)).toEqual(["docs"]);                          // con texto: sin recientes ni '..'
  });
});
