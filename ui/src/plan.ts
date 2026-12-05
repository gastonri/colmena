// Plano de una oficina: zonas rectangulares (en tiles de 16 px) que se juntan en siluetas distintas.
// Puro y sin DOM. La geometría (paredes, muebles, navegación) la deriva `geom.ts` de este plano.
export const COLS = 3;          // puestos por fila en el sector de escritorios
export const SEAT_W = 4;        // ancho de un puesto en tiles
export const SEAT_H = 5;        // alto de un puesto en tiles
export const ROOM_PAD = 1;
export const WALL_H = 2;        // fachada: franja de pared superior de toda zona sin vecino al norte
export const SHAPES = 3;

export type ZoneKind = "desks" | "kitchen" | "meeting" | "bath";
export interface Zone { kind: ZoneKind; x: number; y: number; w: number; h: number }
/** Hueco de puerta de 2 tiles en la pared entre dos zonas. `x,y` = inicio del hueco; `vertical`: la pared es vertical. */
export interface Gap { x: number; y: number; vertical: boolean }
export interface Plan {
  shape: number; rows: number; w: number; h: number;
  zones: Zone[]; seats: { x: number; y: number }[]; gaps: Gap[];
  entrance: { side: "left" | "right"; y: number };     // y en tiles: fila del pasillo inferior del sector de escritorios
}

/** Forma de la oficina de la n-ésima cuenta: se reparten para que las salas vecinas se vean distintas. */
export const shapeOf = (index: number) => ((index % SHAPES) + SHAPES) % SHAPES;

export function buildPlan(shape: number, rows: number): Plan {
  const r = Math.max(1, rows), dh = WALL_H + ROOM_PAD + r * SEAT_H + 1;     // +1: pasillo bajo la última fila de escritorios
  const z = (kind: ZoneKind, x: number, y: number, w: number, h: number): Zone => ({ kind, x, y, w, h });
  let zones: Zone[], gaps: Gap[], dx = 0, side: "left" | "right" = "left";
  switch (shapeOf(shape)) {
    case 0:   // "Bloque": escritorios arriba; cocina y reuniones debajo (más anchas que el sector); baños en un saliente
      zones = [z("desks", 0, 0, 14, dh), z("kitchen", 0, dh, 11, 6), z("meeting", 11, dh, 9, 6), z("bath", 14, 0, 3, 5)];
      gaps = [{ x: 4, y: dh, vertical: false }, { x: 11, y: dh, vertical: false }, { x: 14, y: 3, vertical: true }];
      break;
    case 1:   // "L": ala a la derecha con cocina y reuniones; baños bajo el pasillo
      zones = [z("desks", 0, 0, 14, dh), z("kitchen", 14, 0, 11, 6), z("meeting", 14, 6, 9, 6), z("bath", 0, dh, 4, 4)];
      gaps = [{ x: 14, y: 3, vertical: true }, { x: 17, y: 6, vertical: false }, { x: 1, y: dh, vertical: false }];
      break;
    default:  // "J": la L espejada; la entrada queda a la derecha
      dx = 11; side = "right";
      zones = [z("desks", 11, 0, 14, dh), z("kitchen", 0, 0, 11, 6), z("meeting", 2, 6, 9, 6), z("bath", 22, dh, 3, 4)];
      gaps = [{ x: 11, y: 3, vertical: true }, { x: 4, y: 6, vertical: false }, { x: 22, y: dh, vertical: false }];
  }
  const seats: { x: number; y: number }[] = [];
  for (let i = 0; i < r * COLS; i++) seats.push({ x: dx + ROOM_PAD + (i % COLS) * SEAT_W, y: WALL_H + ROOM_PAD + Math.floor(i / COLS) * SEAT_H });
  return {
    shape: shapeOf(shape), rows: r, zones, seats, gaps, entrance: { side, y: dh - 1 },
    w: Math.max(...zones.map((q) => q.x + q.w)), h: Math.max(...zones.map((q) => q.y + q.h)),
  };
}
