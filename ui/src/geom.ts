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
  furniture: Record<"coffee" | "water" | "cabinet" | "sofaBack" | "sofaFront", Rect>;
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
  const furniture = {                                                                // medidas del arte del pack (2x): mesada 52x32, dispenser 18x34, sillón 66x32
    coffee: { x: 18, y: loungeY, w: 52, h: 32 }, water: { x: 74, y: loungeY, w: 18, h: 32 },
    cabinet: { x: 168, y: loungeY + 2, w: 39, h: 30 },
    sofaBack: { x: 98, y: loungeY + 2, w: 66, h: 32 }, sofaFront: { x: 98, y: loungeY + 2, w: 66, h: 32 },
  };                                                                                 // los muebles quedan entre x=16 y x=208: los pasillos laterales (ROOM_PAD) siguen libres para caminar de la puerta a los escritorios
  for (const k of ["coffee", "water", "cabinet"] as const) blockRect(grid, furniture[k].x, furniture[k].y, furniture[k].w, furniture[k].h);
  blockRect(grid, 98, loungeY, 66, 32);     // los bloqueos terminan en loungeY+32: la fila siguiente queda libre para sentarse y pasar
  const sy = loungeY + 44;                                                           // línea de pies frente al mobiliario
  const windows = [{ x: 140, y: 1, w: 39, h: 30 }];
  const g: Geom = {
    w, h, grid, door: { x: w / 2, y: h - 6 }, spawn: { x: w / 2, y: h + 28 }, loungeY, rows, furniture, windows, clock: { x: w - 22, y: 16 },
    pois: [
      { kind: "coffee", at: { x: 44, y: sy }, face: 1, sit: 0 }, { kind: "water", at: { x: 83, y: sy }, face: 1, sit: 0 },
      { kind: "sofa", at: { x: 119, y: loungeY + 36 }, face: 1, sit: 16 }, { kind: "sofa", at: { x: 143, y: loungeY + 36 }, face: 1, sit: 16 },
      { kind: "cabinet", at: { x: 187, y: sy }, face: -1, sit: 0 },
      { kind: "window", at: { x: 150, y: top - 4 }, face: 1, sit: 0 }, { kind: "window", at: { x: 170, y: top - 4 }, face: 1, sit: 0 },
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
