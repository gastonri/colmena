// Geometría de UNA oficina en píxeles locales (origen = esquina de su caja): navegación, puestos, mobiliario y puntos de interés.
// Se deriva del plano (plan.ts): el vacío fuera de la silueta y las paredes entre zonas bloquean el paso; las puertas no.
import { TILE } from "./art";
import type { Room } from "./layout";
import { blockRect, costRect, makeGrid, CELL, type Grid, type Pt } from "./nav";
import { buildPlan, COLS, SEAT_H, SEAT_W, WALL_H, ROOM_PAD, type ZoneKind } from "./plan";

export type PoiKind = "coffee" | "water" | "sofa" | "window" | "cabinet" | "meeting" | "bath";
export interface Poi { kind: PoiKind; at: Pt; face: 1 | -1; sit: number }   // sit: cuánto baja el cuerpo (0 = de pie)
export interface Rect { x: number; y: number; w: number; h: number }
export type ItemKind = "coffee" | "water" | "sofa" | "cabinet" | "table" | "bathdoor";
export interface Item { kind: ItemKind; rect: Rect }
/** `facade`: nadie al norte, así que lleva franja de pared con ventana. */
export interface ZoneBox { kind: ZoneKind; rect: Rect; facade: boolean }
export interface Geom {
  w: number; h: number; grid: Grid; door: Pt; spawn: Pt; entrance: Rect;
  rows: number; shape: number; pois: Poi[]; items: Item[]; zones: ZoneBox[];
  walls: Rect[];                                   // tabiques entre zonas, con los huecos de puerta ya descontados
  windows: Rect[]; clock: Pt; plate: Pt; board: Pt;
  outline: Rect[];                                 // paredes exteriores (con la abertura de la entrada)
  yard: { x: number; y: number }[];                // celdas (en tiles) del terreno que queda dentro de la caja pero fuera del edificio
}

export const SEAT_REL = { approachX: 32, approachY: 34, sitDepth: 28, deskX: 4, deskY: 46 };   // relativo a la esquina del puesto
const FACADE = WALL_H * TILE;                       // alto de la franja de pared
const WALL_T = 4;                                   // grosor dibujado de un tabique
const cache = new Map<number, Geom>();

export function roomGeom(shape: number, rows: number): Geom {
  const key = shape * 1000 + rows;
  const hit = cache.get(key); if (hit) return hit;
  const plan = buildPlan(shape, rows), w = plan.w * TILE, h = plan.h * TILE;
  const px = (z: { x: number; y: number; w: number; h: number }): Rect => ({ x: z.x * TILE, y: z.y * TILE, w: z.w * TILE, h: z.h * TILE });
  const inside = (x: number, y: number) => plan.zones.some((z) => { const r = px(z); return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h; });
  // Fachada (franja de pared con ventana): solo si NINGUNA zona toca su borde norte; si hay vecina, ahí hay tabique con puerta.
  const hasNorth = (z: { x: number; y: number; w: number; h: number }) => plan.zones.some((o) => o.y + o.h === z.y && o.x < z.x + z.w && z.x < o.x + o.w);
  const zones: ZoneBox[] = plan.zones.map((z) => ({ kind: z.kind, rect: px(z), facade: !hasNorth(z) }));

  const grid = makeGrid(w / CELL, h / CELL);
  for (let cy = 0; cy < grid.h; cy++) for (let cx = 0; cx < grid.w; cx++) {      // fuera de la silueta no se camina
    if (!inside(cx * CELL + CELL / 2, cy * CELL + CELL / 2)) grid.blocked[cy * grid.w + cx] = 1;
  }
  for (const z of zones) if (z.facade) blockRect(grid, z.rect.x, z.rect.y, z.rect.w, FACADE);

  // Tabiques: en cada borde compartido entre dos zonas, menos los huecos de puerta (2 tiles).
  const walls: Rect[] = [];
  const addWall = (vertical: boolean, edge: number, from: number, to: number) => {
    const starts = plan.gaps.filter((g) => g.vertical === vertical && (vertical ? g.x : g.y) * TILE === edge)
      .map((g) => (vertical ? g.y : g.x) * TILE).filter((v) => v >= from && v < to).sort((p, q) => p - q);
    const seg = (a0: number, a1: number) => {
      if (a1 <= a0) return;
      walls.push(vertical ? { x: edge - WALL_T / 2, y: a0, w: WALL_T, h: a1 - a0 } : { x: a0, y: edge - WALL_T / 2, w: a1 - a0, h: WALL_T });
      if (vertical) blockRect(grid, edge - CELL / 2, a0, CELL, a1 - a0); else blockRect(grid, a0, edge - CELL / 2, a1 - a0, CELL);
    };
    let cur = from;
    for (const g0 of starts) { seg(cur, g0); cur = g0 + 2 * TILE; }
    seg(cur, to);
  };
  for (const a of plan.zones) for (const b of plan.zones) if (a !== b) {
    if (a.y + a.h === b.y) { const x0 = Math.max(a.x, b.x), x1 = Math.min(a.x + a.w, b.x + b.w); if (x1 > x0) addWall(false, b.y * TILE, x0 * TILE, x1 * TILE); }
    if (a.x + a.w === b.x) { const y0 = Math.max(a.y, b.y), y1 = Math.min(a.y + a.h, b.y + b.h); if (y1 > y0) addWall(true, b.x * TILE, y0 * TILE, y1 * TILE); }
  }

  const items: Item[] = [], pois: Poi[] = [], windows: Rect[] = [];
  let clock: Pt = { x: 0, y: 0 }, plate: Pt = { x: 0, y: 0 }, board: Pt = { x: 0, y: 0 };
  const put = (kind: ItemKind, r: Rect, block = true) => { items.push({ kind, rect: r }); if (block) blockRect(grid, r.x, r.y, r.w, r.h); };

  for (const z of zones) {
    const r = z.rect, backY = r.y + (z.facade ? FACADE + 4 : 20);                     // dónde se apoyan los muebles
    if (z.facade && z.kind !== "bath" && r.w >= 7 * TILE) windows.push({ x: r.x + (z.kind === "desks" ? 140 : (r.w - 39) / 2), y: r.y + 1, w: 39, h: 30 });
    if (z.kind === "desks") {
      plate = { x: r.x + 4, y: r.y + 8 }; board = { x: r.x + 100, y: r.y + 5 }; clock = { x: r.x + r.w - 22, y: r.y + 16 };
      const top = r.y + (WALL_H + ROOM_PAD) * TILE;
      for (let rr = 0; rr < plan.rows; rr++) for (let c = 0; c < COLS; c++) {
        const sx = r.x + ROOM_PAD * TILE + c * SEAT_W * TILE, sy = top + rr * SEAT_H * TILE;
        blockRect(grid, sx, sy + 48, SEAT_W * TILE, 32);                               // escritorio
        costRect(grid, sx + 16, sy + 8, 32, 40, 6);                                    // zona de la silla: se evita cruzarla
      }
      pois.push({ kind: "window", at: { x: r.x + 150, y: top - 4 }, face: 1, sit: 0 }, { kind: "window", at: { x: r.x + 170, y: top - 4 }, face: 1, sit: 0 });
    } else if (z.kind === "kitchen") {
      let cx = r.x + 20;                                                              // 16 px libres a la izquierda: pasillo hacia el frente
      for (const [kind, iw, ih] of [["coffee", 52, 32], ["water", 18, 32], ["sofa", 66, 32]] as const) {
        if (cx + iw > r.x + r.w - 4) continue;
        const it: Rect = { x: cx, y: backY + (kind === "sofa" ? 2 : 0), w: iw, h: ih };
        put(kind, it);
        if (kind === "coffee") pois.push({ kind: "coffee", at: { x: it.x + 26, y: backY + 44 }, face: 1, sit: 0 });
        if (kind === "water") pois.push({ kind: "water", at: { x: it.x + 9, y: backY + 44 }, face: 1, sit: 0 });
        if (kind === "sofa") pois.push({ kind: "sofa", at: { x: it.x + 21, y: backY + 36 }, face: 1, sit: 16 }, { kind: "sofa", at: { x: it.x + 45, y: backY + 36 }, face: 1, sit: 16 });
        cx += iw + 4;
      }
    } else if (z.kind === "meeting") {
      const table: Rect = { x: r.x + 8, y: r.y + (z.facade ? FACADE + 36 : 52), w: 80, h: 32 };
      put("table", table);
      for (let i = 0; i < 3; i++) pois.push({ kind: "meeting", at: { x: table.x + 14 + i * 26, y: table.y - 12 }, face: 1, sit: 28 });
      const cab: Rect = { x: r.x + 96, y: backY, w: 39, h: 30 };
      put("cabinet", cab);
      pois.push({ kind: "cabinet", at: { x: cab.x + 19, y: backY + 42 }, face: -1, sit: 0 });
    } else {   // bath: dos puertas; quien entra desaparece un rato
      for (const dx of [4, 28]) {
        const d: Rect = { x: r.x + dx, y: z.facade ? r.y + 1 : r.y + 6, w: 16, h: 31 };
        items.push({ kind: "bathdoor", rect: d });
        pois.push({ kind: "bath", at: { x: d.x + 8, y: d.y + 31 + 12 }, face: 1, sit: 0 });
      }
    }
  }

  // Paredes exteriores: cada lado de zona que no toca a otra zona, salvo la abertura de la entrada y la fachada (que ya es pared).
  const outline: Rect[] = [], T = TILE, W = 4;
  const zoneAt = (x: number, y: number) => plan.zones.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
  const entTile = { x: plan.entrance.side === "left" ? 0 : plan.w - 1, y: plan.entrance.y };
  const wallBlock = (x: number, y: number, ww: number, hh: number) => blockRect(grid, x, y, ww, hh);
  for (const q of plan.zones) {
    const facade = zones.find((zz) => zz.rect.x === q.x * T && zz.rect.y === q.y * T)!.facade;
    for (let i = 0; i < q.w; i++) {                                              // lados superior e inferior
      const x = (q.x + i) * T;
      if (!facade && !zoneAt(q.x + i, q.y - 1)) { outline.push({ x, y: q.y * T, w: T, h: W }); wallBlock(x, q.y * T, T, CELL); }
      if (!zoneAt(q.x + i, q.y + q.h)) { outline.push({ x, y: (q.y + q.h) * T - W, w: T, h: W }); wallBlock(x, (q.y + q.h) * T - CELL, T, CELL); }
    }
    for (let j = 0; j < q.h; j++) {                                              // lados izquierdo y derecho
      const y = (q.y + j) * T;
      if (!zoneAt(q.x - 1, q.y + j) && !(entTile.x === q.x && entTile.y === q.y + j)) { outline.push({ x: q.x * T, y, w: W, h: T }); wallBlock(q.x * T, y, CELL, T); }
      if (!zoneAt(q.x + q.w, q.y + j) && !(entTile.x === q.x + q.w - 1 && entTile.y === q.y + j)) { outline.push({ x: (q.x + q.w) * T - W, y, w: W, h: T }); wallBlock((q.x + q.w) * T - CELL, y, CELL, T); }
    }
  }
  const yard: { x: number; y: number }[] = [];
  for (let y = 0; y < plan.h; y++) for (let x = 0; x < plan.w; x++) if (!zoneAt(x, y)) yard.push({ x, y });

  // Entrada: en la pared lateral, a la altura del pasillo bajo los escritorios.
  const ey = plan.entrance.y * TILE, left = plan.entrance.side === "left";
  const entrance: Rect = { x: left ? 0 : w - 6, y: ey, w: 6, h: TILE };
  const g: Geom = {
    w, h, grid, rows: plan.rows, shape: plan.shape, entrance, door: { x: left ? 10 : w - 10, y: ey + 4 }, spawn: { x: left ? -30 : w + 30, y: ey + 4 },   // y+4: la fila de celdas de arriba del pasillo; la de abajo la pisan los tabiques
    pois, items, zones, walls, windows, clock, plate, board, outline, yard,
  };
  cache.set(key, g); return g;
}

export const geomOf = (r: Room) => roomGeom(r.shape, r.rows);

/** Posición local de un puesto: esquina de su celda y punto de aproximación (pies, de pie detrás de la silla). */
export function seatLocal(room: Room, seat: { x: number; y: number }) {
  const sx = (seat.x - room.x) * TILE, sy = (seat.y - room.y) * TILE;
  return { sx, sy, approach: { x: sx + SEAT_REL.approachX, y: sy + SEAT_REL.approachY } };
}
