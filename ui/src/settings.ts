// Ajustes de la UI, persistidos. Todo apagado por defecto: el sonido y las notificaciones se piden explícitamente.
export interface Settings { sound: boolean; desktop: boolean; ambient: boolean }
export const DEFAULT_SETTINGS: Settings = { sound: false, desktop: false, ambient: false };
const KEY = "colmena.settings";
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function loadSettings(st: Store | null): Settings {
  try {
    const raw = JSON.parse(st?.getItem(KEY) ?? "{}") as Record<string, unknown>;
    return { sound: raw.sound === true, desktop: raw.desktop === true, ambient: raw.ambient === true };   // solo `true` literal activa
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(st: Store | null, s: Settings) { try { st?.setItem(KEY, JSON.stringify(s)); } catch { /* modo privado: no persiste */ } }
