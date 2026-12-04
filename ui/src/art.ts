// Arte procedural de reemplazo. Un pack externo se integra reimplementando estas funciones;
// nada fuera de art.ts / draw.ts sabe cómo se dibuja algo.
export const TILE = 16;
export const SPRITE_W = 10, SPRITE_SCALE = 3, BODY_ROWS = 10, LEG_ROWS = 6;
export const BODY_H = (BODY_ROWS + LEG_ROWS) * SPRITE_SCALE;      // 48 px de pies a cabeza
export type Torso = "idle" | "typeA" | "typeB" | "wave" | "sleep";
export type Legs = "stand" | "walkA" | "walkB";

const TORSO: Record<Exclude<Torso, "sleep">, string[]> = {
  idle: ["..HHHHHH..", ".HHHHHHHH.", ".HSSSSSSH.", ".HSESSESH.", "..SSSSSS..", "...SSSS...", ".BBBBBBBB.", "BBBBBBBBBB", "ABBBBBBBBA", "A.BBBBBB.A"],
  typeA: ["..HHHHHH..", ".HHHHHHHH.", ".HSSSSSSH.", ".HSESSESH.", "..SSSSSS..", "...SSSS...", ".BBBBBBBB.", "BBBBBBBBBB", ".ABBBBBBBA", "..A.BBBB.."],
  typeB: ["..HHHHHH..", ".HHHHHHHH.", ".HSSSSSSH.", ".HSESSESH.", "..SSSSSS..", "...SSSS...", ".BBBBBBBB.", "BBBBBBBBBB", "ABBBBBBBB.", "A.BBBB.A.."],
  wave:  ["..HHHHHH..", ".HHHHHHHH.", ".HSSSSSSHA", ".HSESSESHA", "..SSSSSS.A", "...SSSS..A", ".BBBBBBBBA", "BBBBBBBBBB", "ABBBBBBBB.", "A.BBBBBB.."],
};
const SLEEP = ["..........", "..HHHHHH..", ".HHHHHHHH.", ".HSSSSSSH.", ".HSDSSDSH.", "..SSSSSS..", ".BBBBBBBB.", "BBBBBBBBBB", "ABBBBBBBBA", "A.BBBBBB.A"];   // cabeza gacha, ojos cerrados
const LEGS: Record<Legs, string[]> = {
  stand: [".PP....PP.", ".PP....PP.", ".PP....PP.", ".PP....PP.", ".KK....KK.", ".KK....KK."],
  walkA: ["..PP..PP..", ".PP....PP.", "PP......PP", "PP......PP", "KK......KK", "KK......KK"],
  walkB: ["..PPPPPP..", "..PP..PP..", "..PP..PP..", "..PP..PP..", "..KK..KK..", ".KKK..KKK."],
};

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

export interface BodyOpts { torso: Torso; legs?: Legs; shirt: string; id: string; face: 1 | -1; showLegs: boolean }

/** `cx`: centro horizontal; `top`: borde superior de la cabeza. */
export function drawBody(ctx: CanvasRenderingContext2D, cx: number, top: number, o: BodyOpts) {
  const { hair, skin } = look(o.id);
  const pal: Record<string, string> = { H: hair, S: skin, B: o.shirt, A: skin, E: "#111", D: "#111", P: "#2d3347", K: "#15161c" };
  const rows = o.torso === "sleep" ? SLEEP : TORSO[o.torso];
  const all = o.showLegs ? [...rows, ...LEGS[o.legs ?? "stand"]] : rows;
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(top));
  if (o.face === -1) ctx.scale(-1, 1);
  for (let r = 0; r < all.length; r++) {
    const row = all[r]!;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]!;
      if (ch === ".") continue;
      ctx.fillStyle = pal[ch] ?? "#f0f";                              // magenta = letra sin color
      ctx.fillRect((c - SPRITE_W / 2) * SPRITE_SCALE, r * SPRITE_SCALE, SPRITE_SCALE, SPRITE_SCALE);
    }
  }
  ctx.restore();
}

export type DeskScreen = "off" | "dim" | "code" | "term" | "read" | "web" | "alert";
export function drawDesk(ctx: CanvasRenderingContext2D, x: number, y: number, screen: DeskScreen, accent: string, t: number) {
  ctx.fillStyle = "#5a4630"; ctx.fillRect(x, y, 56, 18);
  ctx.fillStyle = "#6e5639"; ctx.fillRect(x, y, 56, 3);
  ctx.fillStyle = "#3d2f20"; ctx.fillRect(x + 2, y + 18, 4, 10); ctx.fillRect(x + 50, y + 18, 4, 10);
  ctx.fillStyle = "#23252d"; ctx.fillRect(x + 18, y - 14, 20, 14);
  const sx = x + 20, sy = y - 12;
  ctx.fillStyle = screen === "off" ? "#0e0f13" : screen === "dim" ? "#2c3a48" : screen === "term" ? "#0b0f0b" : screen === "alert" ? (Math.floor(t / 300) % 2 ? "#a83232" : "#5c1c1c") : screen === "read" ? "#2c3a48" : "#16202b";
  ctx.fillRect(sx, sy, 16, 10);
  const scroll = Math.floor(t / 140);
  if (screen === "code") for (let i = 0; i < 4; i++) {
    const w = 4 + ((scroll + i * 5) * 7) % 10;
    ctx.fillStyle = (i + scroll) % 3 === 0 ? "#e8d44d" : (i + scroll) % 3 === 1 ? accent : "#d8dbe3";
    ctx.fillRect(sx + 1 + ((i + scroll) % 2) * 2, sy + 1 + i * 2, Math.min(w, 13), 1);
  }
  if (screen === "term") {
    for (let i = 0; i < 4; i++) { ctx.fillStyle = "#6fe08a"; ctx.fillRect(sx + 1, sy + 1 + i * 2, 3 + ((scroll + i * 3) * 5) % 9, 1); }
    if (Math.floor(t / 400) % 2) { ctx.fillStyle = "#fff"; ctx.fillRect(sx + 1, sy + 8, 2, 1); }
  }
  if (screen === "web") {                                           // globo girando sobre el escritorio
    ctx.fillStyle = "#3a8fd8"; ctx.beginPath(); ctx.arc(x + 46, y - 4, 6, 0, 7); ctx.fill();
    ctx.fillStyle = "#4fb86a"; const o = (t / 120) % 12; ctx.fillRect(x + 41 + (o % 9), y - 7, 3, 3); ctx.fillRect(x + 41 + ((o + 5) % 9), y - 2, 3, 2);
    ctx.fillStyle = "#6b5a3a"; ctx.fillRect(x + 45, y + 1, 2, 3);
    ctx.fillStyle = "#4fb3ff"; ctx.fillRect(sx + 2, sy + 2, 12, 1); ctx.fillRect(sx + 2, sy + 5, 8, 1);
  }
  if (screen === "read") {                                          // libro abierto
    ctx.fillStyle = "#f2efe6"; ctx.fillRect(x + 4, y + 3, 14, 10); ctx.fillStyle = "#b9b4a4"; ctx.fillRect(x + 11, y + 3, 1, 10);
    ctx.fillStyle = "#7a7566"; for (let i = 0; i < 3; i++) { ctx.fillRect(x + 6, y + 5 + i * 3, 4, 1); ctx.fillRect(x + 13, y + 5 + i * 3, 4, 1); }
    if (Math.floor(t / 1800) % 2) { ctx.fillStyle = "#f2efe6"; ctx.fillRect(x + 12, y + 2, 5, 2); }   // pasa la página
  }
}

export function drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, scale = 1) {
  const w = 18 * scale, h = 16 * scale;
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
  ctx.beginPath(); ctx.moveTo(x + 5 * scale, y + h); ctx.lineTo(x + 9 * scale, y + h + 5 * scale); ctx.lineTo(x + 12 * scale, y + h); ctx.fill();
  ctx.fillStyle = "#111"; ctx.font = `bold ${12 * scale}px ui-monospace,Menlo,monospace`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
}
