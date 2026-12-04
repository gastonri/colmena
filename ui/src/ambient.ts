// Ambiente según la hora real. Puro.
/** 0 = noche cerrada, 1 = pleno día; transiciones suaves al amanecer (6-8) y al atardecer (18-20). */
export function daylight(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const ramp = (a: number, b: number) => Math.max(0, Math.min(1, (h - a) / (b - a)));
  return Math.min(ramp(6, 8), 1 - ramp(18, 20));
}
export const nightAlpha = (hour: number) => (1 - daylight(hour)) * 0.5;

const mix = (a: number[], b: number[], k: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * k));
export function skyColor(hour: number): string {
  const d = daylight(hour), h = ((hour % 24) + 24) % 24;
  const dusk = h > 5 && h < 9 || h > 17 && h < 21;
  const day = [120, 180, 235], night = [16, 22, 48], warm = [235, 140, 90];
  let c = mix(night, day, d);
  if (dusk) c = mix(c, warm, 0.35 * (1 - Math.abs(d - 0.5) * 2));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
export const clockText = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
/** Reloj a partir de una hora decimal (permite forzar la hora en pruebas). */
export function clockFromHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
