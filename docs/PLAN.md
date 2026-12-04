# Plan

```
hooks por cuenta ──POST──> servidor local (axum + WS) ──> UI (Tauri, canvas)
transcripts ~/.claude-*/projects ──(respaldo)──┘
```

| Fase | Contenido | Estado |
|------|-----------|--------|
| 1 | Cimientos: workspace, cuentas, eventos, store, servidor HTTP, hook | HECHA (commit 508fe22) |
| 2 | Instalador de hooks, WebSocket, watcher de transcripts | HECHA (commit 6f54bdb) |
| 2b | **Validar hooks contra Claude Code real** (guía: `docs/PHASE-2B-GUIDE.md`) en la Mac con una cuenta de prueba (formato del JSON, eventos, `CLAUDE_CONFIG_DIR` en el entorno del hook) | PENDIENTE, bloqueante antes de fiarse del resto |
| 3a | **Oficina en canvas (UI web servida por el servidor)**: sala por cuenta, personajes con animación por estado, panel de agentes, reconexión. Arte procedural de reemplazo | HECHA |
| 3d | **Oficina viva**: puerta de entrada/salida, caminar con pathfinding, sentarse, descansos (café, agua, sillón), sueño, actividad según herramienta (código, terminal, libro, globo), espera con urgencia creciente, confeti, ciclo día/noche, ventanas, reloj, gato | HECHA (arte procedural) |
| 3b | Shell Tauri 2 que envuelve la UI (necesita WebKit; no compila en el contenedor) | pendiente |
| 3c | Integrar el pack de arte externo (implementar la interfaz de `ui/src/art.ts`) y verificar su licencia | pendiente |
| 4 | Notificaciones: burbujas y sonido (espera input / termina) | pendiente |
| 5 | Lanzar agentes: selector cuenta+proyecto, PTY (`portable-pty`) + xterm.js, siempre con cuenta explícita | pendiente |
| 6 | Uso: puente de `statusLine` por cuenta (contexto restante, límites). Lo más frágil: va al final | pendiente |
| 7 | Empaquetado: release con LTO, instalar el hook en ruta estable, build macOS/Linux/Windows | pendiente |

## Oficina viva: lo que falta (segunda ola)
- Sonido (teclas, murmullo, chimes): va con la Fase 4. Silenciado por defecto.
- Pizarra donde se juntan dos agentes del mismo proyecto.
- Subagentes como ayudantes pequeños junto al personaje principal (requiere rastrear `SubagentStart/Stop` en el servidor).
- Ir al archivero cuando usan Grep/Glob (el punto de interés ya existe en `geom.ts`; falta dispararlo).
- Con el pack de arte: animaciones reales de caminar/sentarse/leer.

## Próximos pasos inmediatos
1. Crear el repo en GitHub (¿`gastonri/colmena`?), conectarlo a la sesión y subir el trabajo.
2. Prueba real de la Fase 2b en la Mac.
3. Elegir pack de arte y verificar licencia (descarga manual).
4. Fase 3.

## Riesgos
- Esquema de hooks de Claude Code puede cambiar entre versiones.
- Motores web distintos por SO (WebKit en macOS/Linux, WebView2 en Windows): probar el canvas en cada uno.
- Envolver el `statusLine` del usuario es frágil.
- Licencia del arte.
