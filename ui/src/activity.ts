// Qué muestra la pantalla y qué pose toma el cuerpo según el estado y la herramienta. Puro.
import type { Status } from "./types";

export type Screen = "off" | "dim" | "code" | "term" | "read" | "web" | "alert";
export type Pose = "idle" | "typeA" | "typeB" | "wave" | "sleep";

export function screenFor(status: Status, tool: string | null, sleeping: boolean): Screen {
  if (sleeping) return "off";
  if (status === "waiting") return "alert";
  if (status !== "working") return "dim";
  switch (tool) {
    case "Bash": return "term";
    case "Read": return "read";
    case "WebSearch": case "WebFetch": return "web";
    case null: return "dim";                              // entre herramientas: pensando
    default: return "code";                               // Edit, Write, Grep, Task, MCP…
  }
}

export function poseFor(status: Status, tool: string | null, sleeping: boolean, t: number): Pose {
  if (sleeping) return "sleep";
  if (status === "waiting") return "wave";
  if (status !== "working" || tool === "Read" || tool === null) return "idle";   // leyendo o pensando: sin teclear
  return Math.floor(t / 170) % 2 ? "typeA" : "typeB";
}

/** Hay "burbuja de pensamiento" cuando trabaja pero no hay herramienta en curso. */
export const isThinking = (status: Status, tool: string | null) => status === "working" && tool === null;

/** Urgencia de quien espera: 0 al principio, hasta 1 tras `full` ms. */
export const urgency = (waitingMs: number, full = 30000) => Math.max(0, Math.min(1, waitingMs / full));
