# Handoff (leer primero si retomás)

**Última actualización:** Fases 4, 5 y 6 hechas, más CI en macOS/Linux/Windows. Todo con arte procedural y probado contra eventos y procesos simulados. Repo remoto: https://github.com/gastonri/colmena (rama `main`).

## Dónde vive el trabajo
En `gastonri/colmena` (GitHub). La sesión de la nube lo tiene en `/home/user/colmena`; si se recicla, clonar el remoto.

## Qué se pidió (resumen del usuario, en español)
Revisar su setup de Claude Code (3 cuentas, `CLAUDE_CONFIG_DIR`), revisar pixel-agents, y hacer
"el nuestro" multi-cuenta, de escritorio (macOS/Linux/Windows), mejor rendimiento que TypeScript
→ Rust + Tauri. Nombre provisorio, pack de arte externo. Documentar avance para no perder el trabajo.

## Estado
- Hecho y probado (14 tests + prueba punta a punta con 3 cuentas falsas): cuentas, eventos, store,
  servidor HTTP/WS con token y Origin, hook, instalador/desinstalador, watcher de transcripts.
- Hecho en la Fase 3d: `ui/src/{nav,geom,sim,activity,ambient,draw}.ts`. 28 tests (vitest). Verificado con capturas (`docs/img/oficina-viva.png`), con 21 agentes y sin errores de consola. Para ver descansos rápido en una prueba: en la consola del navegador, `for (const a of __sim.actors.values()) a.breakAfter = 0`.
- Hecho en la Fase 3a: UI web en `ui/` (canvas, sala por cuenta, panel, reconexión), 7 tests (vitest) y verificada con capturas de Chromium contra el servidor real. Ver `docs/img/oficina-fase3.png`.
- Shell Tauri hecho: Actions → workflow "desktop" → Run workflow → bajar artefacto `colmena-macos-latest`. Sin firmar: en macOS clic derecho → Abrir, o `xattr -dr com.apple.quarantine Colmena.app`. Falta probarlo en la Mac. Panel "Conexión con Claude Code…" del sidebar instala/quita hooks y uso por cuenta (sin terminal). El arte sigue procedural.
- Fase 4: `ui/src/{notify,sound,settings}.ts`. Fase 5: `crates/server/src/terminal.rs` + `ui/src/{launch,term}.ts`. Fase 6: `crates/core/src/{usage,statusline}.rs`, `crates/statusline`, `ui/src/usageUi.ts`.
- CI: `.github/workflows/ci.yml`. Consultar resultados: `gh api repos/gastonri/colmena/actions/runs`.
- Capturas: `docs/img/`.
- **Fase 2b hecha** (Claude Code 2.1.337, macOS, cuenta de prueba `colmena-test`). Hallazgos:
  - Los hooks llegan con `CLAUDE_CONFIG_DIR` correcto, `session_id` estable, `cwd` y `transcript_path` bajo `projects/` de la cuenta; `PreToolUse`/`PostToolUse` traen `tool_name`. Los 7 eventos del instalador existen y llegan.
  - `Notification` trae `notification_type`. `idle_prompt` ("Claude is waiting for your input") significa que terminó el turno y espera el próximo mensaje: **no** es espera de atención. Antes se marcaba `waiting` por error; `store.rs` ahora lo deja en `idle` y solo los demás tipos (permiso, elicitación, sin campo) son `waiting`. Test con el payload real.
  - Faltó capturar el nombre exacto del tipo de permiso en el log crudo. Se trata como `waiting` por defecto, así que no depende del nombre.
  - Un permiso guardado en `.claude/settings.local.json` del proyecto ("no volver a preguntar") evita el aviso: para pruebas de permisos usar una carpeta nueva.
  - Ojo con el alias `claude` del shell del usuario (pisado): usar la ruta `~/.local/bin/claude` y una Terminal real (no `!`, que corre sin TTY).
- **statusLine validado** con Claude Code 2.1.337 (cuenta `colmena-test`, sin statusLine previo): llegan los límites 5h y 7d (porcentaje y reinicio) y el contexto por sesión, y se ven en el panel y bajo el escritorio. No se probó envolver un statusLine ya existente del usuario con Claude real (sí hay tests).
- **Lanzar desde la oficina validado** con un `claude` real (Claude Code 2.1.337, cuenta `colmena-test`): la terminal embebida funciona y se puede escribir, la cuenta y la carpeta quedan fijadas, y el personaje aparece y cambia de estado.
- **No probado:** Windows; `vaastvault-notes` nunca leído.

## Pendiente: pasar a hooks en las cuentas reales
Hoy las cuentas reales NO tienen hooks: Colmena adivina las sesiones por transcript y por procesos `claude` vivos
(`crates/server/src/live.rs`, decisión 31). Es un sustituto. Lo correcto es `colmena-server install-hooks --account <id>`
en `personal`, `brightwheel` y `rootstrap` (pide confirmación, deja backup y es reversible): da `SessionStart/End` exactos,
estado en vivo (trabajando/esperando) y sin depender de `ps`/`lsof`. Limitación conocida de los hooks: tras reiniciar el servidor,
una sesión inactiva reaparece recién con su próximo evento (el modo por procesos puede seguir como respaldo).

## Comandos útiles
```bash
colmena-server status                      # por cuenta: hooks y uso instalados
colmena-server install-hooks | uninstall-hooks [--account ID] [--dry-run] [--yes]
colmena-server install-statusline | uninstall-statusline [--account ID] [--dry-run] [--yes]
COLMENA_CLAUDE_BIN=/ruta/a/claude-falso.sh colmena-server   # probar lanzar sin gastar sesiones reales
```

## Cómo verificar que todo sigue sano
```bash
cd colmena && cargo test                         # esperado: todo verde
cd ui && npm install && npm test && npm run build   # 7 tests + build
# Ver la oficina: compilar la UI y arrancar el servidor desde la raíz del repo:
#   ./target/debug/colmena-server   → imprime http://127.0.0.1:<puerto>/?token=… (secreta)
```
Prueba manual con cuentas falsas: ver `README.md` (usar `HOME` y `COLMENA_HOME` temporales).

## Pendientes que requieren al usuario
- Nombre y dueño del repo en GitHub, conectado a la sesión.
- Acceso a `gastonri/vaastvault-notes` o conexión a su Mac.
- Probar en su Mac (en este orden): y lanzar un `claude` real desde la oficina; descargar el pack de arte (itch.io) y confirmar licencia.
- Confirmar cómo se comporta Orca con `CLAUDE_CONFIG_DIR`.

## Reglas de trabajo acordadas
- Español rioplatense en la conversación. Sin guiones largos en textos para humanos (regla de escritura del usuario).
- No tocar `settings.json` reales sin consentimiento explícito; no subir nada a GitHub sin que el repo esté indicado.
- Commits con la firma de atribución que indique el entorno de la sesión.
