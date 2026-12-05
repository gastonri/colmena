// Hoja de sprites del pack "Pixel Office" de 2dPig (CC0, ver public/art/pixel-office/CREDITS.md).
// Si la hoja no carga (o no hay DOM, como en los tests), `sheetReady()` es false y todo se dibuja con arte procedural.
export interface SpriteRect { x: number; y: number; w: number; h: number }
const r = (x: number, y: number, w: number, h: number): SpriteRect => ({ x, y, w, h });

/** Coordenadas dentro de `sheet.png` (256x160). */
export const SPR = {
  people: [r(2, 105, 15, 23), r(19, 104, 19, 24), r(40, 107, 13, 21), r(3, 132, 17, 23), r(22, 132, 17, 23)],
  desk: r(85, 47, 26, 16),
  table: r(115, 47, 40, 16),
  door: r(98, 120, 16, 31),
  sofaBlue: r(120, 83, 33, 16),
  plant: r(170, 65, 14, 19),
  window: r(59, 96, 26, 21),
  cabinet: r(84, 70, 26, 20),
  cooler: r(147, 140, 9, 17),
  coffeeMaker: r(159, 91, 7, 11),
  mug: r(169, 95, 8, 7),
  cat: r(65, 129, 16, 13),
};

/** Paleta del pack (Sweetie-16), para lo que se dibuja a mano y debe combinar. */
export const PAL = { sky: "#41a6f6", hi: "#73eff7", navy: "#29366f", white: "#f4f4f4", mist: "#94b0c2", slate: "#566c86", ink: "#1a1c2c", steel: "#333c57", orange: "#ef7d57", red: "#b13e53" };

let img: HTMLImageElement | null = null;
export const sheetReady = () => img !== null;

export function loadSprites(src = "/art/pixel-office/sheet.png") {
  if (typeof Image === "undefined" || img) return;
  const i = new Image();
  i.onload = () => { img = i; };                                   // hasta entonces (o si falla) se usa el arte procedural
  i.src = src;
}

/** Dibuja `s` con su esquina superior izquierda en (x, y), a `scale`. `cropTop`: solo las últimas filas (alto en px de la hoja). */
export function drawSprite(ctx: CanvasRenderingContext2D, s: SpriteRect, x: number, y: number, scale = 2, opts: { flip?: boolean; fromRow?: number } = {}) {
  if (!img) return;
  const sy = s.y + (opts.fromRow ?? 0), sh = s.h - (opts.fromRow ?? 0), w = s.w * scale, h = sh * scale;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y + (opts.fromRow ?? 0) * scale));
  if (opts.flip) { ctx.translate(w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(img, s.x, sy, s.w, sh, 0, 0, w, h);
  ctx.restore();
}

/** Estira el sprite a un rectángulo (para ventanas, que no encajan en un múltiplo entero). */
export function drawSpriteFit(ctx: CanvasRenderingContext2D, s: SpriteRect, x: number, y: number, w: number, h: number) {
  if (img) ctx.drawImage(img, s.x, s.y, s.w, s.h, Math.round(x), Math.round(y), w, h);
}
