import { drawBubble, drawCharacter, drawDesk, Frame, shade, SPRITE_H, SPRITE_SCALE, SPRITE_W, TILE } from "./art";
import { layoutOffice, UNKNOWN } from "./layout";
import { ENDED_LINGER_MS, State } from "./state";
import type { Agent } from "./types";

const base = (p: string | null) => (p ? p.split(/[\\/]/).filter(Boolean).pop() ?? "" : "");

export function frameFor(a: Agent, t: number): Frame {
  if (a.status !== "working") return "idle";
  return Math.floor(t / 180) % 2 ? "typeA" : "typeB";
}

export function render(ctx: CanvasRenderingContext2D, st: State, w: number, h: number, t: number, now: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#14161c"; ctx.fillRect(0, 0, w, h);
  const agents = st.visible(now);
  const office = layoutOffice(st.accounts, agents, st.order);
  if (!office.rooms.length) { return emptyMessage(ctx, w, h); }

  const fit = Math.min(w / (office.w * TILE), h / (office.h * TILE));
  const s = Math.max(0.5, Math.floor(fit * 2) / 2);                    // escala en pasos de 0.5: píxeles nítidos
  ctx.setTransform(s, 0, 0, s, Math.floor((w - office.w * TILE * s) / 2), 12);
  ctx.imageSmoothingEnabled = false;

  for (const r of office.rooms) {
    const px = r.x * TILE, py = r.y * TILE, pw = r.w * TILE;
    const col = r.account.color;
    for (let ty = 0; ty < r.h; ty++) for (let tx = 0; tx < r.w; tx++) {   // piso en damero teñido
      ctx.fillStyle = shade(col, (tx + ty) % 2 ? 0.22 : 0.26);
      ctx.fillRect(px + tx * TILE, py + ty * TILE, TILE, TILE);
    }
    ctx.fillStyle = shade(col, 0.55); ctx.fillRect(px, py, pw, TILE * 2);   // pared
    ctx.fillStyle = col; ctx.fillRect(px, py + TILE * 2 - 3, pw, 3);        // zócalo con el color de la cuenta
    ctx.fillStyle = "#fff"; ctx.font = "bold 13px ui-monospace,Menlo,monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(r.account.id === UNKNOWN ? "sin cuenta" : r.account.name, px + 8, py + TILE);

    for (const seat of r.seats) {
      const occupant = agents.find((a) => office.seatOf.get(a.session_id) === seat);
      drawSeat(ctx, seat.x * TILE, seat.y * TILE, occupant, col, t, now, st);
    }
  }
}

function drawSeat(ctx: CanvasRenderingContext2D, x: number, y: number, a: Agent | undefined, color: string, t: number, now: number, st: State) {
  const deskX = x + 4, deskY = y + 46;
  if (!a) { drawDesk(ctx, deskX, deskY, "off", color); return; }
  const ended = a.status === "ended";
  const since = st.endedAt.get(a.session_id);
  ctx.globalAlpha = ended ? Math.max(0.15, 0.55 * (1 - (now - (since ?? now)) / ENDED_LINGER_MS)) : 1;
  const bob = a.status === "idle" ? Math.round(Math.sin(t / 700 + (a.session_id.length)) * 1) : 0;   // respira
  drawCharacter(ctx, x + 17, y + 14 + bob, frameFor(a, t), color, a.session_id);
  drawDesk(ctx, deskX, deskY, a.status === "working" ? "on" : "dim", color);
  ctx.globalAlpha = 1;

  if (a.status === "waiting") {                                           // pide atención: rebota y parpadea
    const hop = Math.round(Math.abs(Math.sin(t / 250)) * 4);
    drawBubble(ctx, x + 23 + SPRITE_W * SPRITE_SCALE / 2 - 9, y - 6 - hop, "!", Math.floor(t / 400) % 2 ? "#ffd23f" : "#ff8f3f");
  }
  ctx.globalAlpha = ended ? 0.5 : 1;
  ctx.fillStyle = "#cfd3dc"; ctx.font = "10px ui-monospace,Menlo,monospace"; ctx.textAlign = "center"; ctx.textBaseline = "top";
  const name = base(a.cwd) || a.session_id.slice(0, 6);
  ctx.fillText(name.length > 11 ? name.slice(0, 10) + "…" : name, x + 32, y + 66);
  if (a.status === "working" && a.tool) { ctx.fillStyle = shade(color, 1.2); ctx.fillText(a.tool.slice(0, 11), x + 32, y + 1 + SPRITE_H * 0); }
  ctx.globalAlpha = 1;
}

function emptyMessage(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#6b7080"; ctx.font = "14px ui-monospace,Menlo,monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("Esperando al servidor…", w / 2, h / 2);
}
