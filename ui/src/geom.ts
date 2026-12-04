// Geometría de UNA sala en píxeles locales (origen = esquina de la sala): navegación, puesto, mobiliario y puntos de interés.
import { TILE } from "./art";
import { COLS, LOUNGE_H, ROOM_PAD, SEAT_H, SEAT_W, WALL_H, type Room } from "./layout";
import { blockRect, costRect, makeGrid, CELL, type Grid, type Pt } from "./nav";

export type PoiKind = "coffee" | "water" | "sofa" | "window" | "cabinet";
export interface Poi { kind: PoiKind; at: Pt; face: 1 | -1; sit: number }   // sit: cuánto baja el cuerpo (0 = de pie)
export interface Rect { x: number; y: number; w: number; h: number }
export interface Geom {
  w: number; h: number; grid: Grid; door: Pt; spawn: Pt;
  loungeY: number; rows: number; pois: Poi[];
  furniture: Record<"coffee" | "water" | "cabinet" | "plant" | "sofaBack" | "sofaFront", Rect>;
  windows: Rect[]; clock: Pt;
}

export const SEAT_REL = { approachX: 32, approachY: 34, sitDepth: 28, deskX: 4, deskY: 46 };   // relativo a la esquina del puesto
const cache = new Map<number, Geom>();

export function roomGeom(rows: number, wTiles: number): Geom {
  const key = rows * 100 + wTiles;
  const hit = cache.get(key); if (hit) return hit;
  const w = wTiles * TILE, hTiles = WALL_H + ROOM_PAD + rows * SEAT_H + LOUNGE_H, h = hTiles * TILE;
  const grid = makeGrid(w / CELL, h / CELL);
  blockRect(grid, 0, 0, w, WALL_H * TILE);                                         // pared
  const top = (WALL_H + ROOM_PAD) * TILE;
  for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
    const sx = ROOM_PAD * TILE + c * SEAT_W * TILE, sy = top + r * SEAT_H * TILE;
    blockRect(grid, sx, sy + 48, SEAT_W * TILE, 32);                               // escritorio
    costRect(grid, sx + 16, sy + 8, 32, 40, 6);                                    // zona de la silla: se evita cruzarla
  }
  const loungeY = top + rows * SEAT_H * TILE;
  const furniture = {
    coffee: { x: 24, y: loungeY, w: 16, h: 26 }, water: { x: 56, y: loungeY, w: 16, h: 28 },
    cabinet: { x: 160, y: loungeY, w: 22, h: 28 }, plant: { x: 196, y: loungeY + 4, w: 18, h: 24 },
    sofaBack: { x: 96, y: loungeY + 2, w: 48, h: 14 }, sofaFront: { x: 94, y: loungeY + 16, w: 52, h: 14 },
  };
  for (const k of ["coffee", "water", "cabinet", "plant"] as const) blockRect(grid, furniture[k].x, furniture[k].y, furniture[k].w, furniture[k].h);
  blockRect(grid, 94, loungeY, 52, 30);
  const sy = loungeY + 44;                                                           // línea de pies frente al mobiliario
  const windows = [{ x: 104, y: 6, w: 32, h: 20 }, { x: 144, y: 6, w: 32, h: 20 }];
  const g: Geom = {
    w, h, grid, door: { x: w / 2, y: h - 6 }, spawn: { x: w / 2, y: h + 28 }, loungeY, rows, furniture, windows, clock: { x: w - 14, y: 16 },
    pois: [
      { kind: "coffee", at: { x: 32, y: sy }, face: 1, sit: 0 }, { kind: "water", at: { x: 64, y: sy }, face: 1, sit: 0 },
      { kind: "sofa", at: { x: 118, y: loungeY + 36 }, face: 1, sit: 16 }, { kind: "sofa", at: { x: 130, y: loungeY + 36 }, face: 1, sit: 16 },
      { kind: "cabinet", at: { x: 171, y: sy }, face: -1, sit: 0 },
      { kind: "window", at: { x: 120, y: top - 4 }, face: 1, sit: 0 }, { kind: "window", at: { x: 160, y: top - 4 }, face: 1, sit: 0 },
    ],
  };
  cache.set(key, g); return g;
}

export const geomOf = (r: Room) => roomGeom(Math.ceil(r.seats.length / COLS), r.w);

/** Posición local de un puesto: esquina de su celda y punto de aproximación (pies, de pie detrás de la silla). */
export function seatLocal(room: Room, seat: { x: number; y: number }) {
  const sx = (seat.x - room.x) * TILE, sy = (seat.y - room.y) * TILE;
  return { sx, sy, approach: { x: sx + SEAT_REL.approachX, y: sy + SEAT_REL.approachY } };
}
