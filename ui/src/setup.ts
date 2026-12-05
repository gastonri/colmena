// Panel "Conexión": instalar/quitar hooks y uso por cuenta desde la UI, con confirmación. Sin tocar nada sin consentimiento.
export interface SetupRow { id: string; name: string; config_dir: string; hooks: boolean; usage: boolean }
export type What = "hooks" | "usage";

export async function fetchSetup(token: string, f: typeof fetch = fetch): Promise<SetupRow[]> {
  try {
    const r = await f("/api/setup", { headers: { authorization: `Bearer ${token}` } });
    return r.ok ? ((await r.json()) as SetupRow[]) : [];
  } catch { return []; }
}

export function confirmText(row: SetupRow, what: What, install: boolean): string {
  const f = `${row.config_dir}/settings.json`;
  if (what === "hooks") return install
    ? `Agregar los hooks de Colmena a ${f}?\nSe reenvían eventos a localhost. Se guarda un backup (settings.json.colmena.backup) y no se tocan hooks ajenos.`
    : `Quitar los hooks de Colmena de ${f}?`;
  return install
    ? `Envolver tu statusLine en ${f}?\nTu línea sigue igual; solo se reportan límites de uso y contexto a localhost. Backup incluido.`
    : `Restaurar tu statusLine original en ${f}?`;
}

export async function applySetup(token: string, id: string, what: What, install: boolean, f: typeof fetch = fetch): Promise<string | null> {
  try {
    const r = await f("/api/setup", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ account_id: id, what, action: install ? "install" : "uninstall" }) });
    return r.ok ? null : (await r.text()) || `Error ${r.status}`;
  } catch { return "No se pudo contactar al servidor."; }
}
