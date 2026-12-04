// Navegación: grilla de celdas de 8 px, A* de 4 vecinos con costos. Puro, sin DOM.
export const CELL = 8;
export interface Pt { x: number; y: number }        // píxeles
export interface Grid { w: number; h: number; blocked: Uint8Array; cost: Float32Array }

export function makeGrid(w: number, h: number): Grid {
  return { w, h, blocked: new Uint8Array(w * h), cost: new Float32Array(w * h).fill(1) };
}
export const inGrid = (g: Grid, cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < g.w && cy < g.h;

export function blockRect(g: Grid, x: number, y: number, w: number, h: number) {
  for (let cy = Math.floor(y / CELL); cy < Math.ceil((y + h) / CELL); cy++)
    for (let cx = Math.floor(x / CELL); cx < Math.ceil((x + w) / CELL); cx++) if (inGrid(g, cx, cy)) g.blocked[cy * g.w + cx] = 1;
}
export function costRect(g: Grid, x: number, y: number, w: number, h: number, c: number) {
  for (let cy = Math.floor(y / CELL); cy < Math.ceil((y + h) / CELL); cy++)
    for (let cx = Math.floor(x / CELL); cx < Math.ceil((x + w) / CELL); cx++) if (inGrid(g, cx, cy)) g.cost[cy * g.w + cx] = c;
}
export const cellOf = (p: Pt) => ({ cx: Math.floor(p.x / CELL), cy: Math.floor(p.y / CELL) });
export const centerOf = (cx: number, cy: number): Pt => ({ x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2 });

/** Camino (centros de celda) desde `from` hasta `to`, sin incluir la celda de partida. Inicio y meta ignoran bloqueos. */
export function findPath(g: Grid, from: Pt, to: Pt): Pt[] | null {
  const s = cellOf(from), t = cellOf(to);
  if (!inGrid(g, s.cx, s.cy) || !inGrid(g, t.cx, t.cy)) return null;
  const idx = (cx: number, cy: number) => cy * g.w + cx;
  const start = idx(s.cx, s.cy), goal = idx(t.cx, t.cy);
  if (start === goal) return [];
  const gs = new Float32Array(g.w * g.h).fill(Infinity), prev = new Int32Array(g.w * g.h).fill(-1);
  const open: [number, number][] = [];                   // [f, idx], heap binario mínimo
  const push = (f: number, i: number) => { open.push([f, i]); let k = open.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (open[p]![0] <= open[k]![0]) break; [open[p], open[k]] = [open[k]!, open[p]!]; k = p; } };
  const pop = () => { const top = open[0]!; const last = open.pop()!; if (open.length) { open[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < open.length && open[l]![0] < open[m]![0]) m = l; if (r < open.length && open[r]![0] < open[m]![0]) m = r; if (m === k) break; [open[m], open[k]] = [open[k]!, open[m]!]; k = m; } } return top; };
  const hh = (i: number) => Math.abs((i % g.w) - t.cx) + Math.abs(Math.floor(i / g.w) - t.cy);
  gs[start] = 0; push(hh(start), start);
  while (open.length) {
    const [, cur] = pop();
    if (cur === goal) {
      const out: Pt[] = []; for (let i = cur; i !== start; i = prev[i]!) out.push(centerOf(i % g.w, Math.floor(i / g.w)));
      return out.reverse();
    }
    const cx = cur % g.w, cy = Math.floor(cur / g.w);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx, ny = cy + dy;
      if (!inGrid(g, nx, ny)) continue;
      const n = idx(nx, ny);
      if (g.blocked[n] && n !== goal) continue;
      const ng = gs[cur]! + g.cost[n]!;
      if (ng < gs[n]!) { gs[n] = ng; prev[n] = cur; push(ng + hh(n), n); }
    }
  }
  return null;
}
