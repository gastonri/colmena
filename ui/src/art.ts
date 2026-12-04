// Arte procedural de reemplazo. Un pack externo se integra implementando `Art` (ver render.ts);
// nada fuera de este archivo conoce cómo se dibuja un personaje.
export const TILE = 16;
export type Frame = "idle" | "typeA" | "typeB";

const SPRITE: Record<Frame, string[]> = {
  idle: [
    "..HHHHHH..", ".HHHHHHHH.", ".HSSSSSSH.", ".HSESSESH.", "..SSSSSS..",
    "...SSSS...", ".BBBBBBBB.", "BBBBBBBBBB", "ABBBBBBBBA", "A.BBBBBB.A",
  ],
  typeA: [
    "..HHHHHH..", ".HHHHHHHH.", ".HSSSSSSH.", ".HSESSESH.", "..SSSSSS..",
    "...SSSS...", ".BBBBBBBB.", "BBBBBBBBBB", ".ABBBBBBBA", "..A.BBBB..",
  ],
  typeB: [
    "..HHHHHH..", ".HHHHHHHH.", ".HSSSSSSH.", ".HSESSESH.", "..SSSSSS..",
    "...SSSS...", ".BBBBBBBB.", "BBBBBBBBBB", "ABBBBBBBB.", "A.BBBB.A..",
  ],
};
export const SPRITE_W = 10, SPRITE_H = 10, SPRITE_SCALE = 3;

const HAIR = ["#2b1d14", "#6b3f1d", "#c9a227", "#1c1c28", "#9c3d2e", "#8d8d96"];
const SKIN = ["#f1c9a5", "#d9a679", "#a8744b", "#7a4e2f"];

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

/** Apariencia estable por sesión. `>>>` (sin signo): con `>>` el índice podía ser negativo. */
export function look(sessionId: string) {
  const h = hash(sessionId);
  return { hair: HAIR[h % HAIR.length]!, skin: SKIN[(h >>> 8) % SKIN.length]! };
}

export function drawCharacter(ctx: CanvasRenderingContext2D, x: number, y: number, frame: Frame, shirt: string, sessionId: string) {
  const { hair, skin } = look(sessionId);
  const pal: Record<string, string> = { H: hair, S: skin, B: shirt, A: skin, E: "#111" };
  const rows = SPRITE[frame];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]!;
      if (ch === ".") continue;
      ctx.fillStyle = pal[ch] ?? "#f0f";   // magenta = letra sin color, imposible de pasar por alto
      ctx.fillRect(x + c * SPRITE_SCALE, y + r * SPRITE_SCALE, SPRITE_SCALE, SPRITE_SCALE);
    }
  }
}

export function drawDesk(ctx: CanvasRenderingContext2D, x: number, y: number, screen: "off" | "dim" | "on", accent: string) {
  ctx.fillStyle = "#5a4630"; ctx.fillRect(x, y, 56, 18);          // tablero
  ctx.fillStyle = "#6e5639"; ctx.fillRect(x, y, 56, 3);
  ctx.fillStyle = "#3d2f20"; ctx.fillRect(x + 2, y + 18, 4, 10); ctx.fillRect(x + 50, y + 18, 4, 10);
  ctx.fillStyle = "#23252d"; ctx.fillRect(x + 18, y - 14, 20, 14); // monitor
  ctx.fillStyle = screen === "on" ? accent : screen === "dim" ? "#2c3a48" : "#14161c";
  ctx.fillRect(x + 20, y - 12, 16, 10);
  ctx.fillStyle = "#23252d"; ctx.fillRect(x + 26, y - 1, 4, 3);
}

export function drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string) {
  ctx.fillStyle = bg; ctx.fillRect(x, y, 18, 16);
  ctx.beginPath(); ctx.moveTo(x + 5, y + 16); ctx.lineTo(x + 9, y + 21); ctx.lineTo(x + 12, y + 16); ctx.fill();
  ctx.fillStyle = "#111"; ctx.font = "bold 12px ui-monospace,Menlo,monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, x + 9, y + 9);
}
