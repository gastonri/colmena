# Colmena

Oficina pixel-art de escritorio que muestra tus sesiones de Claude Code como personajes,
**multi-cuenta desde el diseño**: cada cuenta (`CLAUDE_CONFIG_DIR`) es una colmena con su color.
Inspirada en [pixel-agents](https://github.com/pixel-agents-hq/pixel-agents), que asume una sola cuenta.

> Nombre provisorio. Estado: **Fases 1, 2, 3a y 3d hechas** (núcleo + oficina web viva). Falta probar hooks reales (2b), el shell de escritorio y el pack de arte.

![Oficina viva](docs/img/oficina-viva.png)

Si retomás el trabajo con una sesión nueva, leé en este orden:
1. `docs/HANDOFF.md`, y `docs/PHASE-2B-GUIDE.md` para la prueba real pendiente (qué está hecho, qué sigue, cómo probar)
2. `docs/REQUIREMENTS.md`
3. `docs/PLAN.md`
4. `docs/DECISIONS.md` y `docs/CONTEXT.md`

## Uso rápido (núcleo)
```bash
cargo test                                  # 14 tests
cargo build
./target/debug/colmena-server status        # cuentas ~/.claude-* y si tienen hooks
./target/debug/colmena-server install-hooks --dry-run
./target/debug/colmena-server install-hooks --account personal   # pide confirmación
./target/debug/colmena-server                # sirve en 127.0.0.1 (puerto en ~/.colmena/server.json)
```
`COLMENA_HOME` aísla el estado (útil para pruebas); `COLMENA_PORT` fija el puerto.

## Estructura
- `crates/core`: tipos y reglas sin red (cuentas, eventos, estado de agentes, instalador de hooks).
- `crates/server`: HTTP + WebSocket (axum), watcher de transcripts, CLI de gestión de hooks.
- `ui/`: oficina en canvas (Vite + TypeScript). `npm run build`; el servidor la sirve desde `ui/dist` (o `COLMENA_UI_DIR`).
- `crates/hook`: binario mínimo que Claude Code ejecuta en cada evento y reenvía al servidor.
