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
- **No probado:** hooks contra Claude Code real; macOS; Windows; `vaastvault-notes` nunca leído.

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
- Probar en su Mac (en este orden): hooks reales (`docs/PHASE-2B-GUIDE.md`), `install-statusline` con una cuenta de prueba (¿llegan límites y contexto?), y lanzar un `claude` real desde la oficina; descargar el pack de arte (itch.io) y confirmar licencia.
- Confirmar cómo se comporta Orca con `CLAUDE_CONFIG_DIR`.

## Reglas de trabajo acordadas
- Español rioplatense en la conversación. Sin guiones largos en textos para humanos (regla de escritura del usuario).
- No tocar `settings.json` reales sin consentimiento explícito; no subir nada a GitHub sin que el repo esté indicado.
- Commits con la firma de atribución que indique el entorno de la sesión.
