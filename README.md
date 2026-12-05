# Colmena

Oficina pixel-art de escritorio que muestra tus sesiones de Claude Code como personajes,
**multi-cuenta desde el diseño**: cada cuenta (`CLAUDE_CONFIG_DIR`) es una colmena con su color.
Inspirada en [pixel-agents](https://github.com/pixel-agents-hq/pixel-agents), que asume una sola cuenta.

> Nombre provisorio. Estado: **Fases 1 a 6 hechas** (núcleo, oficina viva, avisos, lanzar agentes y uso) con CI en macOS/Linux/Windows. Hooks validados contra Claude Code real (2b). Falta probar el statusLine real, el shell de escritorio y el pack de arte.

![Oficina viva](docs/img/oficina-viva.png)

Si retomás el trabajo con una sesión nueva, leé en este orden:
1. `docs/HANDOFF.md`, y `docs/PHASE-2B-GUIDE.md` para la prueba real pendiente (qué está hecho, qué sigue, cómo probar)
2. `docs/REQUIREMENTS.md`
3. `docs/PLAN.md`
4. `docs/DECISIONS.md` y `docs/CONTEXT.md`

## Uso rápido (núcleo)
```bash
cargo test                                  # 33 tests
cargo build
./target/debug/colmena-server status        # cuentas ~/.claude-* y si tienen hooks
./target/debug/colmena-server install-hooks --dry-run
./target/debug/colmena-server install-hooks --account personal   # pide confirmación
./target/debug/colmena-server install-statusline --account personal   # envuelve tu statusLine (límites y contexto)
./target/debug/colmena-server                # sirve en 127.0.0.1; imprime la URL de la oficina con su token
```
`COLMENA_HOME` aísla el estado (útil para pruebas); `COLMENA_PORT` fija el puerto.

## Estructura
- `crates/core`: tipos y reglas sin red (cuentas, eventos, estado de agentes, instalador de hooks).
- `crates/server`: HTTP + WebSocket (axum), watcher de transcripts, CLI de gestión de hooks.
- `ui/`: oficina en canvas (Vite + TypeScript). `npm run build`; el servidor la sirve desde `ui/dist` (o `COLMENA_UI_DIR`).
- `crates/statusline`: envuelve tu `statusLine`; reporta límites de uso y contexto y deja tu línea intacta.
- `crates/hook`: binario mínimo que Claude Code ejecuta en cada evento y reenvía al servidor.

## Arte
Sprites del pack [Pixel Office de 2dPig](https://2dpig.itch.io/pixel-office) (CC0), en `ui/public/art/pixel-office/`. Gracias, 2dPig.

## Capturas
![Lanzar agente](docs/img/lanzar-agente.png)
![Uso y contexto](docs/img/uso-contexto.png)
