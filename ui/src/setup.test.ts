import { describe, expect, it } from "vitest";
import { applySetup, confirmText, fetchSetup } from "./setup";
const row = { id: "a", name: "A", config_dir: "/h/.claude", hooks: false, usage: false };
describe("setup", () => {
  it("confirm text names the file and backup", () => {
    expect(confirmText(row, "hooks", true)).toContain("/h/.claude/settings.json");
    expect(confirmText(row, "hooks", true)).toContain("backup");
    expect(confirmText(row, "usage", false)).toContain("Restaurar");
  });
  it("apply sends the right body and reports errors", async () => {
    let body = "";
    const ok = (async (_u: string, i: RequestInit) => { body = String(i.body); return new Response("", { status: 200 }); }) as unknown as typeof fetch;
    expect(await applySetup("t", "a", "usage", true, ok)).toBeNull();
    expect(JSON.parse(body)).toEqual({ account_id: "a", what: "usage", action: "install" });
    const bad = (async () => new Response("no es JSON", { status: 409 })) as unknown as typeof fetch;
    expect(await applySetup("t", "a", "hooks", true, bad)).toBe("no es JSON");
  });
  it("fetch returns [] on failure", async () => {
    expect(await fetchSetup("t", (async () => { throw new Error("x"); }) as unknown as typeof fetch)).toEqual([]);
  });
});
