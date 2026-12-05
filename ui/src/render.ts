import { clockFromHour, nightAlpha, skyColor } from "./ambient";
import { isThinking, poseFor, screenFor, urgency } from "./activity";
import { BODY_H, drawBody, drawBubble, drawDesk, shade, TILE } from "./art";
import { drawBathDoor, drawOutline, drawPath, drawYard, grassPattern, drawCabinet, drawCat, drawCoffee, drawConfetti, drawEntrance, drawFloor, drawSofaBack, drawSofaFront, drawTable, drawWall, drawWalls, drawWhiteboard, drawWater, drawZ, drawZoneFloor } from "./draw";
import { geomOf, seatLocal } from "./geom";
import { layoutOffice, UNKNOWN, type Office, type Room } from "./layout";
import { Sim, type Actor } from "./sim";
import type { State } from "./state";
import { barColor, clampPct } from "./usageUi";
import type { Agent } from "./types";
import { nameOf } from "./notify";

const FONT = "ui-monospace,Menlo,monospace";
const BOTTOM_MARGIN = 40;                                          // espacio bajo la última sala: los personajes entran por ahí

export function render(ctx: CanvasRenderingContext2D, st: State, sim: Sim, w: number, h: number, t: number, now: number, dt: number, hour: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#14161c"; ctx.fillRect(0, 0, w, h);
  const agents = st.visible(now);
  const office = layoutOffice(st.accounts, agents, st.order);
  if (!office.rooms.length) return emptyMessage(ctx, w, h);
  sim.update(now, dt, office, agents);

  const fit = Math.min(w / (office.w * TILE), h / (office.h * TILE + BOTTOM_MARGIN));
  const s = Math.max(0.5, Math.floor(fit * 2) / 2);                 // escala en pasos de 0.5: píxeles nítidos
  const ox = Math.floor((w - office.w * TILE * s) / 2);
  ctx.setTransform(s, 0, 0, s, ox, 12); ctx.imageSmoothingEnabled = false;                       // suelo: pasto en toda la escena
  ctx.fillStyle = grassPattern(ctx); ctx.fillRect(-ox / s - 64, -12 / s - 64, w / s + 128, h / s + 128);
  if (nightAlpha(hour) > 0) { ctx.fillStyle = `rgba(8,12,38,${Math.min(0.62, nightAlpha(hour))})`; ctx.fillRect(-ox / s - 64, -12 / s - 64, w / s + 128, h / s + 128); }
  for (const r of office.rooms) {
    ctx.setTransform(s, 0, 0, s, ox + r.x * TILE * s, 12 + r.y * TILE * s);
    ctx.imageSmoothingEnabled = false;
    drawRoom(ctx, r, office, agents, sim, st, t, now, hour);
  }
}

function drawRoom(ctx: CanvasRenderingContext2D, r: Room, office: Office, agents: Agent[], sim: Sim, st: State, t: number, now: number, hour: number) {
  const g = geomOf(r), col = r.account.color;
  const actors = [...sim.actors.values()].filter((a) => a.roomId === r.account.id);
  const mine = agents.filter((a) => office.roomOf.get(a.session_id) === r);
  const inBath = (a: Actor) => a.mode === "poi" && a.poi !== null && g.pois[a.poi]?.kind === "bath";   // dentro del baño no se ve

  // -1) exterior: patio en los huecos y camino de piedra desde la entrada
  drawYard(ctx, g.yard, TILE, t);
  { const e = g.entrance, left = e.x < g.w / 2; drawPath(ctx, left ? -2 * TILE : g.w, e.y, 2 * TILE, TILE); }
  // 0) zonas: piso y fachada (pared con ventana). Fuera de la silueta no se dibuja nada.
  for (const z of g.zones) {
    const q = z.rect;
    ctx.save(); ctx.translate(q.x, q.y);
    if (z.kind === "desks") drawFloor(ctx, q.w, q.h, col); else drawZoneFloor(ctx, z.kind, q.w, q.h, z.facade ? 32 : 0);
    if (z.facade) {
      const wins = g.windows.filter((m) => m.x >= q.x && m.x < q.x + q.w && m.y >= q.y && m.y < q.y + 32).map((m) => ({ ...m, x: m.x - q.x, y: m.y - q.y }));
      drawWall(ctx, q.w, col, skyColor(hour), wins, z.kind === "desks" ? clockFromHour(hour) : "", g.clock.x - q.x, g.clock.y - q.y);
    }
    ctx.restore();
  }
  drawWalls(ctx, g.walls);
  drawOutline(ctx, g.outline);
  drawEntrance(ctx, g.entrance, col);
  drawWhiteboard(ctx, g.board.x, g.board.y, mine.filter((a) => a.status === "working").length);
  const title = r.account.id === UNKNOWN ? "sin cuenta" : r.account.name;
  ctx.font = `bold 11px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const tw = Math.min(90, Math.ceil(ctx.measureText(title).width));
  ctx.fillStyle = col; ctx.fillRect(g.plate.x, g.plate.y, tw + 10, 16);                // placa con el color de la cuenta
  ctx.fillStyle = "#fff"; ctx.fillText(title, g.plate.x + 5, g.plate.y + 8.5, 88);

  // 1) puestos: cuerpo sentado (si hay) y escritorio encima, que le tapa las piernas
  for (const seat of r.seats) {
    const ag = mine.find((a) => office.seatOf.get(a.session_id) === seat);
    const act = ag ? sim.actors.get(ag.session_id) : undefined;
    const { sx, sy } = seatLocal(r, seat);
    const seated = act && act.at === "desk" && act.sit > 0;
    if (seated) drawSeated(ctx, act, col, t);
    const screen = !act ? "off" : seated && act.mode === "seated" ? screenFor(act.status, act.tool, act.sleeping) : act.status === "waiting" ? "alert" : "dim";
    drawDesk(ctx, sx + 4, sy + 46, ag ? screen : "off", col, t);
    if (ag) {
      label(ctx, nameOf(ag), sx + 32, sy + 66);
      const pct = st.usage.context[ag.session_id];
      if (pct !== undefined) contextBar(ctx, sx + 16, sy + 78, 32, clampPct(pct));     // cuánto contexto le queda
    }
  }

  // 2) muebles. Sillón y mesa de reuniones se dibujan en dos pasadas: quien se sienta queda "dentro" (entre el respaldo y el frente)
  const coffeeBusy = actors.some((a) => a.mode === "poi" && a.poi !== null && g.pois[a.poi]?.kind === "coffee");
  for (const it of g.items) {
    if (it.kind === "coffee") drawCoffee(ctx, it.rect, coffeeBusy, t);
    else if (it.kind === "water") drawWater(ctx, it.rect, t);
    else if (it.kind === "cabinet") drawCabinet(ctx, it.rect);
    else if (it.kind === "sofa") drawSofaBack(ctx, it.rect);
    else if (it.kind === "bathdoor") drawBathDoor(ctx, it.rect);
  }
  for (const a of actors) if (a.at === "poi" && a.sit > 0) drawBodyAt(ctx, a, col, "idle", t);
  for (const it of g.items) { if (it.kind === "sofa") drawSofaFront(ctx, it.rect); else if (it.kind === "table") drawTable(ctx, it.rect); }

  // 3) los que caminan o están de pie, de atrás hacia adelante
  const standing = actors.filter((a) => !(a.at && a.sit > 0) && !inBath(a));
  const pet = sim.pets.get(r.account.id);
  type Drawable = { y: number; draw: () => void };
  const list: Drawable[] = standing.map((a) => ({ y: a.y, draw: () => drawBodyAt(ctx, a, col, "idle", t) }));
  if (pet) list.push({ y: pet.y, draw: () => drawCat(ctx, pet.x, pet.y, pet.face, pet.path.length > 0, pet.walk) });
  list.sort((p, q) => p.y - q.y).forEach((d) => d.draw());

  // 4) efectos y burbujas, siempre por encima
  for (const a of actors) if (!inBath(a)) effects(ctx, a, t, now);

  const dark = nightAlpha(hour) + (actors.length === 0 ? 0.16 : 0);             // oficina vacía: luces bajas
  if (dark > 0) { ctx.fillStyle = `rgba(8,12,38,${Math.min(0.62, dark)})`; for (const z of g.zones) ctx.fillRect(z.rect.x, z.rect.y, z.rect.w, z.rect.h); }
}

function contextBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, usedPct: number) {
  ctx.fillStyle = "#0e0f13"; ctx.fillRect(x - 1, y - 1, w + 2, 5);
  ctx.fillStyle = barColor(usedPct); ctx.fillRect(x, y, Math.max(1, Math.round((w * usedPct) / 100)), 3);
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  const s = text.length > 11 ? text.slice(0, 10) + "…" : text;
  ctx.font = `bold 10px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.strokeStyle = "#1a1c2c"; ctx.strokeText(s, x, y);   // contorno: se lee sobre cualquier fondo
  ctx.fillStyle = "#f4f4f4"; ctx.fillText(s, x, y);
}

const topOf = (a: Actor) => a.y - BODY_H + a.sit * a.sitDepth;

function drawSeated(ctx: CanvasRenderingContext2D, a: Actor, col: string, t: number) {
  const settled = a.mode === "seated";
  const torso = settled ? poseFor(a.status, a.tool, a.sleeping, t) : "idle";
  drawBody(ctx, a.x, topOf(a), { torso, shirt: col, id: a.id, face: 1, showLegs: a.sit < 0.45 });
}

function drawBodyAt(ctx: CanvasRenderingContext2D, a: Actor, col: string, torso: "idle", t: number) {
  const moving = a.mode === "walk" || a.mode === "entering" || a.mode === "exiting";
  const legs = moving ? (Math.floor(a.walk) % 2 ? "walkA" : "walkB") : "stand";
  const bob = moving ? Math.round(Math.abs(Math.sin(a.walk * Math.PI)) * 1) : 0;
  drawBody(ctx, a.x, topOf(a) - bob, { torso, legs, shirt: col, id: a.id, face: a.face, showLegs: a.sit < 0.45 });
  if (a.mode === "poi" && a.sit === 0 && a.poi !== null) {                           // taza en la mano
    ctx.fillStyle = "#f2efe6"; ctx.fillRect(a.x + a.face * 16 - 2, a.y - 26 + Math.round(Math.sin(t / 500)), 5, 5);
  }
}

function effects(ctx: CanvasRenderingContext2D, a: Actor, t: number, now: number) {
  const hx = a.x, hy = topOf(a);
  if (a.mode === "entering" || a.mode === "exiting") return;
  if (a.status === "waiting") {
    const u = urgency(now - a.statusSince), sc = 1 + u * 0.7;
    const hop = Math.round(Math.abs(Math.sin(t / (300 - u * 150))) * (3 + u * 4));
    const flash = Math.floor(t / (420 - u * 250)) % 2;
    drawBubble(ctx, hx - 9 * sc, hy - 22 * sc - hop, "!", u > 0.6 ? (flash ? "#ff5a4a" : "#ffd23f") : flash ? "#ffd23f" : "#ff8f3f", sc);
  } else if (isThinking(a.status, a.tool) && a.mode === "seated") {
    drawBubble(ctx, hx - 9, hy - 22, ".".repeat(1 + Math.floor(t / 350) % 3), "#e9ecf5");
  } else if (now < a.doneUntil) {
    drawBubble(ctx, hx - 9, hy - 22, "✓", "#7bd88f");
    if (a.confetti) drawConfetti(ctx, hx, hy, now - (a.doneUntil - 2600));
  }
  if (a.sleeping) drawZ(ctx, hx, hy, t);
  if (a.status === "working" && a.tool && a.mode === "seated") {
    ctx.fillStyle = shade("#9fe3b0", 1); ctx.font = `10px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "bottom"; ctx.fillText(a.tool.slice(0, 11), hx, hy - 3);
  }
}

function emptyMessage(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#6b7080"; ctx.font = `14px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("Esperando al servidor…", w / 2, h / 2);
}
