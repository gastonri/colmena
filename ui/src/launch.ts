// Lanzar agentes: validación previa en el cliente (el servidor valida de nuevo, esto es solo UX) y carpetas recientes. Puro.
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

const ABS = /^(\/|[A-Za-z]:[\\/]|\\\\)/;                  // unix, unidad de Windows o UNC
export function validateLaunch(accountId: string, cwd: string): string | null {
  if (!accountId) return "Elegí una cuenta.";
  const c = cwd.trim();
  if (!c) return "Escribí la carpeta del proyecto.";
  if (!ABS.test(c)) return "Usá una ruta absoluta (por ejemplo /Users/vos/proyecto).";
  return null;
}

const KEY = "colmena.recentDirs", MAX = 8;
export function loadRecent(st: Store | null): string[] {
  try { const v = JSON.parse(st?.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, MAX) : []; }
  catch { return []; }
}
/** La carpeta usada pasa al frente; sin duplicados ni vacías; tope de `MAX`. */
export function pushRecent(st: Store | null, cwd: string): string[] {
  const c = cwd.trim();
  const next = c ? [c, ...loadRecent(st).filter((x) => x !== c)].slice(0, MAX) : loadRecent(st);
  try { st?.setItem(KEY, JSON.stringify(next)); } catch { /* sin almacenamiento: no persiste */ }
  return next;
}

export interface TermInfo { id: string; account_id: string; cwd: string; alive: boolean }
export const tabTitle = (t: TermInfo) => `${t.account_id} · ${t.cwd.split(/[\\/]/).filter(Boolean).pop() || t.cwd}`;

export async function apiLaunch(token: string, accountId: string, cwd: string, cols: number, rows: number, f: typeof fetch = fetch): Promise<{ id: string } | { error: string }> {
  try {
    const r = await f("/api/launch", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ account_id: accountId, cwd: cwd.trim(), cols, rows }) });
    if (r.status === 201) return (await r.json()) as { id: string };
    const text = await r.text();
    return { error: r.status === 401 ? "Sin permiso: abrí la oficina con la URL que imprime el servidor (lleva el token)." : text || `Error ${r.status}` };
  } catch { return { error: "No se pudo contactar al servidor." }; }
}
