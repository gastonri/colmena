// Mobiliario, ventana/reloj, mascota y efectos. Todo en coordenadas locales de la sala.
import { shade } from "./art";
import type { Rect } from "./geom";
import { drawSprite, drawSpriteFit, PAL, sheetReady, SPR } from "./sprites";

export function drawWall(ctx: CanvasRenderingContext2D, w: number, color: string, sky: string, windows: Rect[], clock: string, cx: number, cy: number) {
  if (sheetReady()) {
    ctx.fillStyle = PAL.white; ctx.fillRect(0, 0, w, 32);
    ctx.fillStyle = PAL.mist; ctx.fillRect(0, 12, w, 1); ctx.fillRect(0, 22, w, 1);
    ctx.fillStyle = PAL.slate; ctx.fillRect(0, 0, w, 4);
    ctx.fillStyle = color; ctx.fillRect(0, 28, w, 4);                // zócalo con el color de la cuenta
    for (const r of windows) drawSpriteFit(ctx, SPR.window, r.x, r.y, r.w, r.h);
    if (clock) {
      ctx.fillStyle = PAL.ink; ctx.fillRect(cx - 17, cy - 7, 34, 14);
      ctx.fillStyle = "#ff5d6c"; ctx.font = "bold 11px ui-monospace,Menlo,monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(clock, cx, cy + 1);
    }
    return;
  }
  ctx.fillStyle = shade(color, 0.55); ctx.fillRect(0, 0, w, 32);
  ctx.fillStyle = color; ctx.fillRect(0, 29, w, 3);
  for (const r of windows) {
    ctx.fillStyle = "#e8e4d8"; ctx.fillRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
    ctx.fillStyle = sky; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = "#e8e4d8"; ctx.fillRect(r.x + r.w / 2 - 1, r.y, 2, r.h); ctx.fillRect(r.x, r.y + r.h / 2 - 1, r.w, 2);
  }
  if (!clock) return;
  ctx.fillStyle = "#e8e4d8"; ctx.fillRect(cx - 17, cy - 7, 34, 14);
  ctx.fillStyle = "#111"; ctx.font = "bold 10px ui-monospace,Menlo,monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(clock, cx, cy + 1);
}

/** Pizarra de pared: los garabatos crecen con la cantidad de agentes trabajando (0..n). Determinista. */
export function drawWhiteboard(ctx: CanvasRenderingContext2D, x: number, y: number, working: number) {
  ctx.fillStyle = "#8a8f9c"; ctx.fillRect(x - 2, y - 2, 38, 24);
  ctx.fillStyle = "#f2f2ee"; ctx.fillRect(x, y, 34, 20);
  const lines = Math.min(5, working * 2);
  for (let i = 0; i < lines; i++) {
    ctx.fillStyle = ["#d2574f", "#3f7fd6", "#2f2f2f"][i % 3]!;
    ctx.fillRect(x + 3, y + 3 + i * 3.4, 8 + ((i * 7) % 16), 1.5);
  }
  if (working >= 3) { ctx.strokeStyle = "#d2574f"; ctx.strokeRect(x + 21, y + 11, 10, 6); }   // equipo a full: un recuadro de urgencia
}

export function drawFloor(ctx: CanvasRenderingContext2D, w: number, h: number, color: string) {
  if (sheetReady()) {                                                // ladrillos azules de 32x8, cada fila corrida 16 px
    for (let y = 32, row = 0; y < h; y += 8, row++) {
      for (let x = -(row % 2) * 16; x < w; x += 32) {
        const x0 = Math.max(0, x), x1 = Math.min(w, x + 32);
        ctx.fillStyle = PAL.sky; ctx.fillRect(x0, y, x1 - x0, 8);
        ctx.fillStyle = PAL.hi; ctx.fillRect(x0, y, x1 - x0, 1);
        ctx.fillStyle = PAL.navy; ctx.fillRect(x0, y + 7, x1 - x0, 1);
        if (x + 31 < w && x + 31 >= 0) ctx.fillRect(x + 31, y, 1, 8);
      }
    }
    ctx.globalAlpha = 0.1; ctx.fillStyle = color; ctx.fillRect(0, 32, w, h - 32); ctx.globalAlpha = 1;   // apenas tinte de la cuenta
    return;
  }
  for (let ty = 2; ty < h / 16; ty++) for (let tx = 0; tx < w / 16; tx++) {
    ctx.fillStyle = shade(color, (tx + ty) % 2 ? 0.22 : 0.26); ctx.fillRect(tx * 16, ty * 16, 16, 16);
  }
}

export function drawCoffee(ctx: CanvasRenderingContext2D, r: Rect, busy: boolean, t: number) {
  if (sheetReady()) {
    drawSprite(ctx, SPR.desk, r.x, r.y, 2);                          // mesada
    drawSprite(ctx, SPR.coffeeMaker, r.x + 8, r.y - 12, 2);
    drawSprite(ctx, SPR.mug, r.x + 30, r.y - 5, 2);
    ctx.fillStyle = busy ? "#ff5a4a" : "#6fe08a"; ctx.fillRect(r.x + 10, r.y - 6, 2, 2);
    if (busy) for (let i = 0; i < 3; i++) {                           // vapor
      const p = ((t / 900) + i / 3) % 1;
      ctx.globalAlpha = 0.6 * (1 - p); ctx.fillStyle = "#fff"; ctx.fillRect(r.x + 18 + Math.sin(p * 9 + i) * 2, r.y - 14 - p * 14, 3, 3);
    }
    ctx.globalAlpha = 1;
    return;
  }
  ctx.fillStyle = "#3b3f4a"; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "#2a2d36"; ctx.fillRect(r.x + 2, r.y + 3, r.w - 4, 8);
  ctx.fillStyle = busy ? "#ff5a4a" : "#6fe08a"; ctx.fillRect(r.x + 3, r.y + 14, 3, 3);
  ctx.fillStyle = "#d8dbe3"; ctx.fillRect(r.x + 5, r.y + 19, 6, 5);
  if (busy) for (let i = 0; i < 3; i++) {                           // vapor
    const p = ((t / 900) + i / 3) % 1;
    ctx.globalAlpha = 0.5 * (1 - p); ctx.fillStyle = "#fff"; ctx.fillRect(r.x + 6 + Math.sin(p * 9 + i) * 2, r.y - 4 - p * 14, 3, 3);
  }
  ctx.globalAlpha = 1;
}
export function drawWater(ctx: CanvasRenderingContext2D, r: Rect, t: number) {
  if (sheetReady()) {
    drawSprite(ctx, SPR.cooler, r.x, r.y, 2);
    ctx.fillStyle = PAL.hi; ctx.fillRect(r.x + 5, r.y + 4 + Math.round(Math.sin(t / 700)), 3, 2);   // burbuja
    return;
  }
  ctx.fillStyle = "#cfd6e0"; ctx.fillRect(r.x, r.y + 10, r.w, r.h - 10);
  ctx.fillStyle = "#7ec8f2"; ctx.fillRect(r.x + 2, r.y, r.w - 4, 11);
  ctx.fillStyle = "#b8e4fa"; ctx.fillRect(r.x + 4, r.y + 2 + Math.round(Math.sin(t / 700)), 3, 2);
  ctx.fillStyle = "#47536a"; ctx.fillRect(r.x + 5, r.y + 16, 6, 2);
}
export function drawCabinet(ctx: CanvasRenderingContext2D, r: Rect) {
  if (sheetReady()) { drawSprite(ctx, SPR.cabinet, r.x, r.y, 1.5); return; }
  ctx.fillStyle = "#7d8696"; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "#5d6574"; for (let i = 0; i < 3; i++) ctx.fillRect(r.x + 2, r.y + 2 + i * 9, r.w - 4, 7);
  ctx.fillStyle = "#cfd3dc"; for (let i = 0; i < 3; i++) ctx.fillRect(r.x + r.w / 2 - 3, r.y + 5 + i * 9, 6, 2);
}
export function drawPlant(ctx: CanvasRenderingContext2D, r: Rect, t: number) {
  if (sheetReady()) {
    drawSprite(ctx, SPR.plant, r.x + Math.round(Math.sin(t / 900) * 0.6), r.y, 2);
    return;
  }
  ctx.fillStyle = "#8a5a3a"; ctx.fillRect(r.x + 4, r.y + 14, 10, 10);
  const sw = Math.sin(t / 900) * 1.5;                                 // se mece apenas
  ctx.fillStyle = "#3f9a55";
  for (const [dx, dy, w] of [[2, 4, 6], [9, 2, 6], [5, -2, 7], [-1, 8, 5], [12, 7, 5]] as const) ctx.fillRect(r.x + dx + sw * (1 - dy / 10), r.y + dy, w, 6);
}
export function drawSofaBack(ctx: CanvasRenderingContext2D, r: Rect) {
  if (sheetReady()) { drawSprite(ctx, SPR.sofaBlue, r.x, r.y, 2); return; }
  ctx.fillStyle = "#6a4f8a"; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.fillStyle = "#7d60a0"; ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, 6);
}
export function drawSofaFront(ctx: CanvasRenderingContext2D, r: Rect) {
  if (sheetReady()) { drawSprite(ctx, SPR.sofaBlue, r.x, r.y, 2, { fromRow: 9 }); return; }   // solo cojines y apoyabrazos: quien se sienta queda "dentro"
  ctx.fillStyle = "#7d60a0"; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "#5c4478"; ctx.fillRect(r.x, r.y, 6, r.h); ctx.fillRect(r.x + r.w - 6, r.y, 6, r.h); ctx.fillRect(r.x + 6, r.y + r.h - 3, r.w - 12, 3);
  ctx.fillStyle = "#8d70b0"; ctx.fillRect(r.x + 8, r.y + 1, r.w / 2 - 9, 7); ctx.fillRect(r.x + r.w / 2 + 1, r.y + 1, r.w / 2 - 9, 7);
}

/** Gato: 2 frames al caminar; acurrucado si está quieto. */
export function drawCat(ctx: CanvasRenderingContext2D, x: number, y: number, face: 1 | -1, walking: boolean, phase: number) {
  if (sheetReady()) {
    const hop = walking ? Math.floor(phase) % 2 : 0;                  // al caminar da saltitos
    drawSprite(ctx, SPR.cat, x - 12, y - 20 - hop, 1.5, { flip: face === -1 });
    return;
  }
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); if (face === -1) ctx.scale(-1, 1);
  ctx.fillStyle = "#d9893f";
  if (!walking) {
    ctx.fillRect(-7, -6, 14, 6); ctx.fillRect(3, -9, 6, 5); ctx.fillRect(3, -11, 2, 2); ctx.fillRect(7, -11, 2, 2);
    ctx.fillStyle = "#b86d2c"; ctx.fillRect(-8, -3, 4, 3);
  } else {
    const f = Math.floor(phase) % 2;
    ctx.fillRect(-8, -9, 14, 6); ctx.fillRect(4, -12, 6, 5); ctx.fillRect(4, -14, 2, 2); ctx.fillRect(8, -14, 2, 2);
    ctx.fillRect(-12, -10 - f, 5, 2);
    ctx.fillStyle = "#b86d2c"; ctx.fillRect(-7, -3, 3, 3 + f); ctx.fillRect(2, -3, 3, 3 + (1 - f));
  }
  ctx.restore();
}

export function drawZ(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.fillStyle = "#cfd8ff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (let i = 0; i < 3; i++) {
    const p = ((t / 1600) + i / 3) % 1;
    ctx.globalAlpha = 1 - p; ctx.font = `bold ${8 + i * 3}px ui-monospace,Menlo,monospace`; ctx.fillText("z", x + 8 + p * 14 + i * 3, y - p * 22);
  }
  ctx.globalAlpha = 1;
}

const CONF = ["#ff6b6b", "#ffd23f", "#4fd1ff", "#7bd88f", "#c78bf2", "#ff9f43"];
export function drawConfetti(ctx: CanvasRenderingContext2D, x: number, y: number, ageMs: number) {
  const p = Math.min(1, ageMs / 2600);
  for (let i = 0; i < 18; i++) {
    const a = (i * 2.399) % 6.283, v = 14 + (i % 5) * 7;
    ctx.globalAlpha = 1 - p * p; ctx.fillStyle = CONF[i % CONF.length]!;
    ctx.fillRect(x + Math.cos(a) * v * p * 1.6, y - 10 + Math.sin(a) * v * p * 0.6 + 40 * p * p, 3, 3);
  }
  ctx.globalAlpha = 1;
}

/** Piso de las zonas que no son el sector de escritorios. `y0`: dónde empieza (32 si hay franja de fachada). */
export function drawZoneFloor(ctx: CanvasRenderingContext2D, kind: "kitchen" | "meeting" | "bath" | "desks", w: number, h: number, y0: number) {
  const [a, b] = kind === "kitchen" ? ["#f4f4f4", "#dce6ee"] : kind === "meeting" ? ["#34549a", "#2f4a86"] : ["#bfe6f5", "#a8d6ec"];
  const T = kind === "bath" ? 8 : 16;
  for (let y = y0; y < h; y += T) for (let x = 0; x < w; x += T) {
    ctx.fillStyle = ((x / T) + (y / T)) % 2 ? a : b; ctx.fillRect(x, y, Math.min(T, w - x), Math.min(T, h - y));
  }
  if (kind === "meeting") { ctx.strokeStyle = "#566c86"; ctx.lineWidth = 1; ctx.strokeRect(4.5, y0 + 4.5, w - 9, h - y0 - 9); }   // alfombra con borde
}

/** Tabiques entre zonas (los huecos de puerta no se dibujan). */
export function drawWalls(ctx: CanvasRenderingContext2D, walls: Rect[]) {
  for (const r of walls) {
    ctx.fillStyle = sheetReady() ? PAL.slate : "#4a4f5c"; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = sheetReady() ? PAL.mist : "#7d8696"; if (r.w > r.h) ctx.fillRect(r.x, r.y, r.w, 1); else ctx.fillRect(r.x, r.y, 1, r.h);
  }
}

/** Mesa de reuniones: se dibuja DESPUÉS de quienes se sientan detrás, para taparles las piernas. */
export function drawTable(ctx: CanvasRenderingContext2D, r: Rect) {
  if (sheetReady()) { drawSprite(ctx, SPR.table, r.x, r.y, 2); return; }
  ctx.fillStyle = "#5a4630"; ctx.fillRect(r.x, r.y, r.w, 20); ctx.fillStyle = "#3d2f20"; ctx.fillRect(r.x + 4, r.y + 20, 5, 12); ctx.fillRect(r.x + r.w - 9, r.y + 20, 5, 12);
}

/** Puerta de baño con su cartelito. */
export function drawBathDoor(ctx: CanvasRenderingContext2D, r: Rect) {
  if (sheetReady()) drawSprite(ctx, SPR.door, r.x, r.y, 1);
  else { ctx.fillStyle = "#3b5d9a"; ctx.fillRect(r.x, r.y, r.w, r.h); }
  ctx.fillStyle = PAL.white; ctx.fillRect(r.x + 3, r.y + 3, 10, 7);
  ctx.fillStyle = PAL.ink; ctx.font = "bold 6px ui-monospace,Menlo,monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("WC", r.x + 8, r.y + 7);
}

/** Marca de la entrada: una puerta en el borde de la oficina, con el color de la cuenta. */
export function drawEntrance(ctx: CanvasRenderingContext2D, r: Rect, color: string) {
  ctx.fillStyle = "#1a1c2c"; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = color; ctx.fillRect(r.x, r.y, r.w, 2);
}

// ---- Exterior: pasto, patios y paredes exteriores ----
let grassTile: HTMLCanvasElement | null = null;
/** Baldosa de pasto de 32x32 con motas determinísticas (se cachea). */
export function grassPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  if (typeof document === "undefined") return "#3b8a4c";
  if (!grassTile) {
    grassTile = document.createElement("canvas"); grassTile.width = grassTile.height = 32;
    const g = grassTile.getContext("2d")!;
    g.fillStyle = "#3b8a4c"; g.fillRect(0, 0, 32, 32);
    let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
    for (let i = 0; i < 34; i++) { g.fillStyle = rnd() < 0.5 ? "#34803f" : "#47a057"; g.fillRect(Math.floor(rnd() * 31), Math.floor(rnd() * 31), 2, 1 + Math.floor(rnd() * 2)); }
    for (let i = 0; i < 1; i++) { g.fillStyle = "#f4f4f4"; g.fillRect(Math.floor(rnd() * 30), Math.floor(rnd() * 30), 2, 2); }   // florcitas
  }
  return ctx.createPattern(grassTile, "repeat") ?? "#3b8a4c";
}

const cellHash = (x: number, y: number) => { let h = (x * 374761393 + y * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return (h ^ (h >>> 16)) >>> 0; };

export function tree(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const sw = Math.round(Math.sin(t / 1400 + x) * 0.6);
  ctx.fillStyle = "rgba(10,30,20,.28)"; ctx.fillRect(x - 9, y + 12, 22, 5);                      // sombra
  ctx.fillStyle = "#6b4a2e"; ctx.fillRect(x - 1, y + 2, 4, 12);
  ctx.fillStyle = "#2d7a3e"; ctx.fillRect(x - 9 + sw, y - 8, 20, 14); ctx.fillRect(x - 6 + sw, y - 12, 14, 22);
  ctx.fillStyle = "#3f9a55"; ctx.fillRect(x - 6 + sw, y - 10, 10, 8); ctx.fillRect(x - 2 + sw, y - 12, 8, 4);
  ctx.fillStyle = "#58b568"; ctx.fillRect(x - 4 + sw, y - 9, 4, 3);
}
export function bench(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "rgba(10,30,20,.25)"; ctx.fillRect(x, y + 9, 22, 3);
  ctx.fillStyle = "#6b4a2e"; ctx.fillRect(x + 1, y + 7, 3, 4); ctx.fillRect(x + 18, y + 7, 3, 4);
  ctx.fillStyle = "#b3814f"; ctx.fillRect(x, y + 3, 22, 4); ctx.fillStyle = "#8a5f38"; ctx.fillRect(x, y, 22, 3);
}
export function bush(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "#2d7a3e"; ctx.fillRect(x, y + 3, 14, 8); ctx.fillRect(x + 2, y, 10, 11);
  ctx.fillStyle = "#58b568"; ctx.fillRect(x + 3, y + 2, 4, 3); ctx.fillStyle = "#ff9fb2"; ctx.fillRect(x + 9, y + 5, 2, 2);
}

/** Patio en los huecos de la caja: adoquines con borde, y árboles, bancos y arbustos repartidos sin amontonarse. */
export function drawYard(ctx: CanvasRenderingContext2D, cells: { x: number; y: number }[], tile: number, t: number) {
  const key = new Set(cells.map((c) => c.x + "," + c.y));
  for (const c of cells) {
    const x = c.x * tile, y = c.y * tile;
    ctx.fillStyle = (c.x + c.y) % 2 ? "#c9c2b0" : "#bdb5a1"; ctx.fillRect(x, y, tile, tile);
    ctx.fillStyle = "rgba(0,0,0,.10)"; ctx.fillRect(x, y + tile - 1, tile, 1); ctx.fillRect(x + tile - 1, y, 1, tile);
  }
  for (const c of cells) {                                                                  // decoración: máximo una cosa cada tanto
    const hsh = cellHash(c.x, c.y) % 13, x = c.x * tile, y = c.y * tile;
    if (hsh === 0) tree(ctx, x + tile / 2, y + tile / 2, t);
    else if (hsh === 1 && key.has(c.x + 1 + "," + c.y)) bench(ctx, x + 5, y + 3);
    else if (hsh === 2) bush(ctx, x + 1, y + 2);
  }
}

/** Camino de piedra desde la entrada hacia afuera, sobre el pasto. */
export function drawPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  for (let i = 0; i < w; i += 8) for (let j = 0; j < h; j += 8) { ctx.fillStyle = (i / 8 + j / 8) % 2 ? "#c9c2b0" : "#b3ab98"; ctx.fillRect(x + i, y + j, 8, 8); }
}

/** Paredes exteriores del edificio: franja oscura con borde claro hacia afuera. */
export function drawOutline(ctx: CanvasRenderingContext2D, segs: Rect[]) {
  for (const r of segs) {
    ctx.fillStyle = sheetReady() ? PAL.navy : "#2c3347"; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = sheetReady() ? PAL.mist : "#7d8696";
    if (r.w > r.h) ctx.fillRect(r.x, r.y, r.w, 1); else ctx.fillRect(r.x, r.y, 1, r.h);
  }
}
