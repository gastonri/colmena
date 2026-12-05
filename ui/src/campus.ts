// Campus: calles que unen las entradas de los edificios, placita con fuente entre cada par, árboles y faroles.
// Todo en coordenadas del mundo (origen = esquina del office, unidades en px; TILE = 16).
import { TILE } from "./art";
import { bench, bush, tree } from "./draw";
import type { Office, Room } from "./layout";
import { EDGE, GAP } from "./layout";
import { geomOf } from "./geom";

const ROAD = 2 * TILE;                                  // ancho de calle
const STONE = ["#c9c2b0", "#b9b19d"];
const hash = (x: number, y: number) => { let h = (x * 374761393 + y * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return (h ^ (h >>> 16)) >>> 0; };

function paving(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  for (let i = 0; i < w; i += 8) for (let j = 0; j < h; j += 8) {
    ctx.fillStyle = STONE[((x + i) / 8 + (y + j) / 8) & 1]!; ctx.fillRect(x + i, y + j, Math.min(8, w - i), Math.min(8, h - j));
  }
  ctx.fillStyle = "rgba(0,0,0,.14)"; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);   // cordón
}

/** Filas de salas (por y) y su caja. */
function rowsOf(office: Office) {
  const rows = new Map<number, Room[]>();
  for (const r of office.rooms) { const l = rows.get(r.y) ?? []; l.push(r); rows.set(r.y, l); }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort((a, b) => a.x - b.x));
}

export function drawCampus(ctx: CanvasRenderingContext2D, office: Office, t: number) {
  const rows = rowsOf(office), W = office.w * TILE;
  const leftX = (EDGE / 2) * TILE, rightX = W - (EDGE / 2) * TILE;                // centro de las calles laterales
  const vroads: { x: number; y0: number; y1: number }[] = [], hroads: number[] = [], plazas: { x: number; y: number }[] = [];
  const top = 0, bottom = (Math.max(...office.rooms.map((r) => r.y + r.h)) + GAP / 2) * TILE;
  vroads.push({ x: leftX, y0: top, y1: bottom }, { x: rightX, y0: top, y1: bottom });
  for (const row of rows) {
    const rowTop = row[0]!.y * TILE, rowBot = Math.max(...row.map((r) => r.y + r.h)) * TILE;
    hroads.push(rowBot + (GAP / 2) * TILE);                                      // calle bajo cada fila
    for (let i = 0; i + 1 < row.length; i++) {
      const a = row[i]!, b = row[i + 1]!, x = ((a.x + a.w + b.x) / 2) * TILE;      // centro de la calle entre dos edificios
      vroads.push({ x, y0: rowTop, y1: rowBot + (GAP / 2) * TILE });
      plazas.push({ x, y: (rowTop + rowBot) / 2 });
    }
  }
  const lone = office.rooms.length === 1 ? office.rooms[0]! : null;
  if (lone) plazas.push({ x: (lone.x + lone.w + GAP / 2) * TILE, y: (lone.y + lone.h / 2) * TILE });
  // 1) calles
  for (const y of hroads) paving(ctx, leftX - ROAD / 2, y - ROAD / 2, rightX - leftX + ROAD, ROAD);
  for (const v of vroads) paving(ctx, v.x - ROAD / 2, v.y0, ROAD, v.y1 - v.y0 + ROAD / 2);
  // 2) caminos de entrada: de la entrada de cada edificio hasta la calle más cercana
  for (const r of office.rooms) {
    const g = geomOf(r), left = g.entrance.x < g.w / 2, y = r.y * TILE + g.entrance.y;
    const roadX = left ? (r.x === EDGE ? leftX : (rows.flat().filter((o) => o.y === r.y && o.x < r.x).map((o) => (o.x + o.w + r.x) / 2 * TILE).pop() ?? leftX))
                       : (rows.flat().some((o) => o.y === r.y && o.x > r.x) ? ((r.x + r.w + (rows.flat().filter((o) => o.y === r.y && o.x > r.x)[0]!.x)) / 2) * TILE : rightX);
    const edge = left ? r.x * TILE : (r.x + r.w) * TILE;
    const x0 = Math.min(roadX, edge), x1 = Math.max(roadX, edge);
    paving(ctx, x0, y, x1 - x0, TILE);
  }
  if (lone) { const p = plazas[0]!; paving(ctx, p.x, p.y - TILE / 2, rightX - p.x, TILE); }          // la placita sola se une a la calle lateral
  // 3) placitas: círculo adoquinado con borde, fuente al centro, bancos y arbustos alrededor
  for (const p of plazas) plaza(ctx, p.x, p.y, t);
  // 4) árboles y faroles a los costados de las calles, solo sobre pasto (no dentro de edificios ni calles)
  const inRoom = (x: number, y: number) => office.rooms.some((r) => x >= r.x * TILE - 6 && x < (r.x + r.w) * TILE + 6 && y >= r.y * TILE - 6 && y < (r.y + r.h) * TILE + 6);
  const onRoad = (x: number, y: number) => hroads.some((hy) => Math.abs(y - hy) < ROAD / 2 + 4 && x > leftX - ROAD / 2 - 4 && x < rightX + ROAD / 2 + 4) || vroads.some((v) => Math.abs(x - v.x) < ROAD / 2 + 4 && y >= v.y0 - 4 && y < v.y1 + ROAD / 2 + 4);
  const onPlaza = (x: number, y: number) => plazas.some((p) => Math.hypot(x - p.x, y - p.y) < 52);
  for (const v of vroads) for (let y = v.y0 + 24; y < v.y1; y += 48) for (const side of [-1, 1]) {
    const x = v.x + side * (ROAD / 2 + 12), hsh = hash(Math.round(x), Math.round(y)) % 4;
    if (inRoom(x, y) || onRoad(x, y) || onPlaza(x, y) || x < 8 || x > W - 8) continue;
    if (hsh === 0) tree(ctx, x, y, t); else if (hsh === 1) bush(ctx, x - 7, y - 4); else if (hsh === 2) lamp(ctx, x, y);
  }
}

function lamp(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "rgba(10,30,20,.28)"; ctx.fillRect(x - 3, y + 11, 8, 3);
  ctx.fillStyle = "#333c57"; ctx.fillRect(x - 1, y - 6, 2, 17); ctx.fillRect(x - 3, y + 9, 6, 3);
  ctx.fillStyle = "#ffcd75"; ctx.fillRect(x - 3, y - 11, 6, 5); ctx.fillStyle = "#fff3c4"; ctx.fillRect(x - 2, y - 10, 2, 2);
}

function plaza(ctx: CanvasRenderingContext2D, cx: number, cy: number, t: number) {
  const R = 40;
  for (let y = -R; y < R; y += 4) for (let x = -R; x < R; x += 4) {                // disco por celdas de 4 px
    const d = Math.hypot(x + 2, y + 2);
    if (d > R) continue;
    ctx.fillStyle = d > R - 5 ? "#8a8f9c" : d > R - 10 ? "#e0d9c6" : ((x + y) / 4) & 1 ? "#c9c2b0" : "#bdb5a1";
    ctx.fillRect(cx + x, cy + y, 4, 4);
  }
  ctx.fillStyle = "rgba(10,30,60,.25)"; ctx.fillRect(cx - 17, cy - 11, 34, 28);                        // fuente: sombra
  ctx.fillStyle = "#8a8f9c"; ctx.fillRect(cx - 16, cy - 14, 32, 28);
  ctx.fillStyle = "#566c86"; ctx.fillRect(cx - 14, cy - 12, 28, 24);
  ctx.fillStyle = "#41a6f6"; ctx.fillRect(cx - 12, cy - 10, 24, 20);
  ctx.fillStyle = "#73eff7"; const k = Math.floor(t / 400) % 3;                                         // brillos que se mueven
  for (const [dx, dy] of [[-8, -6], [3, 2], [-2, 6], [7, -7]] as const) ctx.fillRect(cx + dx + k, cy + dy, 4, 1);
  ctx.fillStyle = "#f4f4f4"; ctx.fillRect(cx - 2, cy - 12, 4, 10);                                      // surtidor
  ctx.fillStyle = "#94b0c2"; ctx.fillRect(cx - 4 + (k - 1), cy - 14, 8, 2); ctx.fillRect(cx - 1, cy - 16, 2, 3);
  bench(ctx, cx - 11, cy + 24); bench(ctx, cx - 11, cy - 38);
  bush(ctx, cx - 36, cy - 6); bush(ctx, cx + 24, cy - 6);
}
