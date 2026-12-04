# Decisiones

| # | Decisión | Motivo |
|---|----------|--------|
| 1 | Construir desde cero, inspirado en pixel-agents (no fork) | Su modelo de una sola cuenta está en todo el servidor; deshacerlo costaría más que un núcleo propio y chico |
| 2 | Superficie: app de escritorio local (originalmente "web local") | El usuario pidió escritorio multiplataforma y mejor rendimiento |
| 3 | Stack: **Rust** (núcleo/servidor/hook) + **Tauri 2** (shell) + canvas en TypeScript para la UI | Hook sin runtime, poca memoria, ~10 MB, macOS/Linux/Windows. UI nativa pura (Bevy/egui) descartada por la terminal embebida (xterm.js) |
| 4 | Identidad de cuenta = `CLAUDE_CONFIG_DIR` del proceso del hook; respaldo por ruta del transcript | Claude Code ejecuta los hooks con la variable del entorno |
| 5 | El hook es tonto: envía `config_dir` + payload; el servidor resuelve la cuenta | Hook más rápido y simple |
| 6 | Hooks instalados por cuenta, con consentimiento + backup único + escritura atómica | Seguridad sobre archivos del usuario (patrón de pixel-agents) |
| 7 | Token + validación de `Origin` en WebSocket | Sin esto cualquier web abierta podría leer los agentes |
| 8 | Alcance: observar + lanzar + notificaciones + métricas de uso | Elegido por el usuario |
| 9 | Orca reemplaza a Conductor; se saca el tema del symlink de `~/.claude` | Indicación del usuario. El código igual resuelve symlinks |
| 10 | Nombre provisorio: **Colmena** | Cuenta = colmena, agente = abeja. Se cambia luego |
| 11 | Arte: pack externo para personajes y escenario | Elegido por el usuario |
| 12 | La UI es una app web (Vite + TypeScript + canvas, sin framework) servida por el propio servidor; Tauri será un envoltorio fino | Permite desarrollarla y probarla con Chromium en el contenedor; Tauri no compila ahí |
| 13 | Arte procedural de reemplazo detrás de `ui/src/art.ts` | No se puede descargar el pack desde el contenedor; el pack se integra después sin tocar el resto |
| 14 | El layout (`ui/src/layout.ts`) es puro y con tests; el puesto de cada agente depende del orden de llegada | Nadie salta de lugar cuando entra o sale otra sesión |
| 15 | Los archivos estáticos de la UI son públicos; el token solo protege `/api` y `/ws`. La URL con `?token=` se imprime al arrancar y es secreta | Los estáticos no llevan secretos |

## Lecciones técnicas
- `>>` en JS convierte a int32 con signo: un hash `>>> 0` seguido de `>> 8` puede dar índices negativos. Usar `>>>`. (Bug real encontrado con una captura; ahora hay test.)
- Los tests de axum que mezclan `std::process::Command` bloqueante con servidor en el mismo runtime
  necesitan `flavor = "multi_thread"` o se cuelgan.
- El primer token de un comando de hook se parsea respetando comillas (rutas de Windows con espacios).
