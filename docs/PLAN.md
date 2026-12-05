# Plan

```
hooks por cuenta ──POST──> servidor local (axum + WS) ──> UI (Tauri, canvas)
transcripts ~/.claude-*/projects ──(respaldo)──┘
```

| Fase | Contenido | Estado |
|------|-----------|--------|
| 1 | Cimientos: workspace, cuentas, eventos, store, servidor HTTP, hook | HECHA (commit 508fe22) |
| 2 | Instalador de hooks, WebSocket, watcher de transcripts | HECHA (commit 6f54bdb) |
| 2b | **Validar hooks contra Claude Code real** (guía: `docs/PHASE-2B-GUIDE.md`) en la Mac con una cuenta de prueba (formato del JSON, eventos, `CLAUDE_CONFIG_DIR` en el entorno del hook) | HECHA con Claude Code 2.1.337 (ver hallazgos en `docs/HANDOFF.md`) |
| 3a | **Oficina en canvas (UI web servida por el servidor)**: sala por cuenta, personajes con animación por estado, panel de agentes, reconexión. Arte procedural de reemplazo | HECHA |
| 3d | **Oficina viva**: puerta de entrada/salida, caminar con pathfinding, sentarse, descansos (café, agua, sillón), sueño, actividad según herramienta (código, terminal, libro, globo), espera con urgencia creciente, confeti, ciclo día/noche, ventanas, reloj, gato | HECHA (arte procedural) |
| 3b | Shell Tauri 2 (`src-tauri/`) + workflow `desktop.yml` que genera .dmg/.deb/.AppImage/.msi como artefactos | hecho (compila en CI en los 3 SO; no probado en una Mac real) |
| 3c | Integrar el pack de arte externo (implementar la interfaz de `ui/src/art.ts`) y verificar su licencia | pendiente |
| 4 | Notificaciones: política de avisos (testeada), sonido sintetizado (WebAudio, apagado por defecto), notificaciones del sistema, contador en el título | HECHA |
| 5 | Lanzar agentes: `/api/launch` + PTY (`portable-pty`) + xterm.js; cuenta siempre explícita, el cliente nunca elige el comando; formulario con carpetas recientes; pestañas que se reconectan al recargar | HECHA (probada con un `claude` falso; falta probar con el real en la Mac) |
| 6 | Uso: `colmena-statusline` envuelve el `statusLine` del usuario y reporta SOLO límites 5h/7d y contexto; barras en el panel y bajo cada escritorio | HECHA y validada contra Claude Code 2.1.337 (cuenta sin statusLine previo) |
| 6b | **CI** en macOS, Linux y Windows (`.github/workflows/ci.yml`): tests + humo del instalador con cuentas falsas | HECHO y en verde |
| 7 | Empaquetado: release con LTO, instalar el hook en ruta estable, build macOS/Linux/Windows | pendiente |

## Oficina viva: lo que falta (segunda ola)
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
