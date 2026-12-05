// Presentación de uso y contexto. Puro.
import type { Window } from "./types";

/** Verde → ámbar → rojo; el contexto casi lleno y el plan casi agotado deben llamar la atención. */
export function barColor(pct: number): string {
  return pct >= 90 ? "#f27b8a" : pct >= 75 ? "#f59e4f" : pct >= 50 ? "#e8d44d" : "#7bd88f";
}
export const clampPct = (p: number) => (Number.isFinite(p) ? Math.max(0, Math.min(100, p)) : 0);

/** "en 2h 10m", "en 35m", "en 3d 4h" o "ya" si pasó. `nowSec`/`resetsAt` en segundos epoch. */
export function resetsIn(resetsAt: number | null | undefined, nowSec: number): string {
  if (resetsAt == null) return "";
  const s = resetsAt - nowSec;
  if (s <= 0) return "ya";
  const m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d >= 1) return `en ${d}d ${h % 24}h`;
  if (h >= 1) return `en ${h}h ${m % 60}m`;
  return `en ${Math.max(1, m)}m`;
}

export function limitText(label: string, w: Window | null | undefined, nowSec: number): string {
  if (!w) return "";
  const r = resetsIn(w.resets_at, nowSec);
  return `${label} ${Math.round(clampPct(w.used_percentage))}%${r ? " · " + r : ""}`;
}
