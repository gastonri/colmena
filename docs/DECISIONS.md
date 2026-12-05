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
| 16 | La simulación (`ui/src/sim.ts`) es una máquina de estados pura con tiempo y azar inyectados; el dibujo no decide nada | Testeable (28 tests) y reemplazable el arte sin tocar el comportamiento |
| 17 | Coordenadas de los personajes locales a su sala | Si una sala cambia de lugar o de tamaño, nadie queda en otra parte |
| 18 | Pathfinding A* en grilla de 8 px con costos: la zona de la silla "cuesta más" para que no se crucen por detrás de otros | Rutas naturales sin atravesar a los sentados |
| 19 | Sin camino válido, el personaje va directo al destino en vez de quedarse trabado | Un bug de geometría nunca debe congelar la oficina |
| 20 | El agente terminado se conserva 20 s (`ENDED_LINGER_MS`); los ya terminados al conectar no ocupan puesto | Da tiempo a la animación de salida sin llenar de fantasmas al abrir la app |
| 21 | `?hour=22` en la URL fuerza la hora | Pruebas visuales del ciclo día/noche |
| 22 | Política de avisos pura (`notify.ts`): sin aviso al ver un agente por primera vez; "terminó" solo si el turno duró ≥ 8 s; anti-rebote de 4 s por tipo y sesión; un recordatorio a los 60 s | Evitar que la app moleste (al conectar, turnos cortos, rebotes) |
| 23 | Sonido 100% sintetizado (WebAudio), sin archivos ni red; volumen bajo; solo tras un gesto | Sin licencias de audio, sin sorpresas |
| 24 | El `statusLine` se envuelve (`--wrap <base64url>`), no se reemplaza; se rechazan formas raras y ediciones a mano en vez de adivinar | No perder la línea de estado del usuario |
| 25 | Del `statusLine` solo salen límites y `used_percentage` del contexto (campo por campo) | Privacidad: cwd, modelo y costo no salen del proceso |
| 26 | Terminales: el cliente nunca elige el comando; la cuenta se valida contra las conocidas y se fija en `CLAUDE_CONFIG_DIR`; PTY con `portable-pty` (ConPTY en Windows) | Lanzar = ejecutar comandos |
| 27 | Backlog de 256 KB por terminal, enviado bajo el mismo candado que se suscribe | Quien se conecta tarde (o recarga) ve el historial sin huecos |
| 28 | CI en tres sistemas operativos desde temprano | Es la única forma de validar macOS y Windows sin acceso a esas máquinas; ya encontró un bug real |
| 29 | Nombre del agente = `/rename` > nombre de agente > título automático > carpeta > id corto, leído del transcript (`custom-title`, `agent-name`, `ai-title`); un transcript borrado pasa la sesión a `ended` | Los UUID no dicen nada; Claude no emite `SessionEnd` al borrar una sesión |
| 30 | Autocompletado de carpetas al lanzar: `GET /api/dirs` (con token) lista solo nombres de subcarpetas, sin archivos; carpetas ocultas solo si se escribe un `.`; `~` se expande en el servidor | Evita escribir rutas a mano. No amplía el alcance: el mismo token ya permite lanzar en cualquier carpeta |
| 31 | Sin hooks, una sesión cuenta como abierta si hay un proceso `claude` vivo en su carpeta (`ps` + `lsof`, cada 10 s; `CLAUDE_CONFIG_DIR` del proceso da la cuenta); si no se pudo saber, rige la ventana de 2 h por transcript. Una sesión sin proceso y quieta 10 min se da por cerrada | Con hooks desaparece la adivinanza; esto es el sustituto mientras tanto. Solo macOS y Linux (en Windows queda la ventana de 2 h) |
| 32 | Arte: pack "Pixel Office" de 2dPig (CC0), `ui/public/art/pixel-office/`, cargado por `ui/src/sprites.ts`; si no carga, arte procedural de respaldo. Personajes de una sola pose: el movimiento se sugiere con rebote, inclinación y espejo; la cuenta se marca con la sombra bajo los pies, el zócalo, la placa y la cinta del escritorio | Licencia sin restricciones para un proyecto público. Si aparece un pack con personajes animados, el cambio queda en `art.ts` |
| 33 | Oficinas con forma propia | Cada cuenta usa uno de 3 planos (`ui/src/plan.ts`) con sector de escritorios, cocina-cafetería, sala de reuniones y baños; tabiques con puertas, entrada lateral. `geom.ts` deriva navegación y mobiliario del plano; `geom.test.ts` verifica que todo sea alcanzable. |
| 34 | Exterior: pasto, paredes exteriores y patios | La escena tiene pasto de fondo; cada edificio lleva pared exterior (abierta en la entrada, con camino de piedra) y los huecos de su caja son patios con árboles, bancos y arbustos (`geom.ts`: `outline`, `yard`; `draw.ts`: `drawYard`, `drawOutline`). |
| 35 | Campus | `ui/src/campus.ts` dibuja calles de piedra (laterales y bajo cada fila) que unen las entradas, una placita con fuente entre cada par de edificios, árboles, arbustos y faroles. Todo procedural (sin assets nuevos); `layout.ts` sube GAP a 6 y EDGE a 4 tiles para dejar sitio a las calles. |

## Lecciones técnicas
- **El CI en macOS y Windows encontró un bug que Linux no veía**: comparar una ruta inexistente contra una normalizada falla por `/var` → `/private/var` (macOS) y el prefijo `\\?\` (Windows). `real()` ahora normaliza el ancestro existente más largo.
- Un contenedor flex con un canvas `height:100%` realimenta su tamaño: el canvas debe ir `position:absolute; inset:0` dentro de un contenedor con `min-height:0`.
- El test de capas encontró que una sala calculaba 3 filas pero generaba 7 puestos: los puestos se generan por fila completa.
- `>>` en JS convierte a int32 con signo: un hash `>>> 0` seguido de `>> 8` puede dar índices negativos. Usar `>>>`. (Bug real encontrado con una captura; ahora hay test.)
- Los tests de axum que mezclan `std::process::Command` bloqueante con servidor en el mismo runtime
  necesitan `flavor = "multi_thread"` o se cuelgan.
- El primer token de un comando de hook se parsea respetando comillas (rutas de Windows con espacios).
