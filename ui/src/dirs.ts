// Autocompletado de carpetas para "Lanzar agente": helpers puros (el servidor lista, esto solo interpreta lo escrito).
export interface DirListing { path: string; parent: string | null; home: string; dirs: string[]; truncated: boolean }

/** Separa lo escrito en "carpeta a listar" y "prefijo del nombre que se está tipeando". */
export function splitTyped(text: string): { dir: string; prefix: string } {
  const i = Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\"));
  if (i >= 0) return { dir: text.slice(0, i + 1), prefix: text.slice(i + 1) };
  return text.startsWith("~") ? { dir: "~", prefix: "" } : { dir: "", prefix: text };   // sin barra: carpeta personal
}

export const sepOf = (path: string) => (path.includes("\\") && !path.includes("/") ? "\\" : "/");
export const joinPath = (dir: string, name: string) => dir + (dir.endsWith("/") || dir.endsWith("\\") ? "" : sepOf(dir)) + name;

export function filterDirs(dirs: string[], prefix: string): string[] {
  const p = prefix.toLowerCase();
  return dirs.filter((d) => d.toLowerCase().startsWith(p));
}

export interface Suggestion { label: string; value: string; kind: "recent" | "up" | "dir" }
/** Sugerencias: recientes (si no se escribió nada), ".." para subir y las subcarpetas que coinciden. `value` ya termina en separador. */
export function buildSuggestions(text: string, l: DirListing, recent: string[]): Suggestion[] {
  const { prefix } = splitTyped(text);
  const sep = sepOf(l.path), out: Suggestion[] = [];
  if (!text.trim()) for (const r of recent) out.push({ label: r, value: r.endsWith(sep) ? r : r + sep, kind: "recent" });
  if (!prefix && l.parent) out.push({ label: "..", value: l.parent.endsWith(sep) ? l.parent : l.parent + sep, kind: "up" });
  for (const d of filterDirs(l.dirs, prefix)) out.push({ label: d, value: joinPath(l.path, d) + sep, kind: "dir" });
  return out;
}

export async function apiDirs(token: string, path: string, f: typeof fetch = fetch): Promise<DirListing | null> {
  try {
    const hidden = splitTyped(path).prefix.startsWith(".");
    const r = await f(`/api/dirs?path=${encodeURIComponent(splitTyped(path).dir)}&hidden=${hidden}`, { headers: { authorization: `Bearer ${token}` } });
    return r.ok ? ((await r.json()) as DirListing) : null;
  } catch { return null; }
}
