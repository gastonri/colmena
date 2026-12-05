# Requisitos

## Funcionales
| ID | Requisito | Fase | Estado |
|----|-----------|------|--------|
| F1 | Descubrir cuentas (`~/.claude`, `~/.claude-*`) o leer `accounts.json` | 1 | hecho |
| F2 | Etiquetar cada evento con su cuenta (por `CLAUDE_CONFIG_DIR`, respaldo por ruta del transcript, symlinks resueltos) | 1 | hecho |
| F3 | Estado por agente: idle / working (+herramienta) / waiting / ended | 1 | hecho |
| F4 | Instalar/quitar hooks por cuenta con consentimiento, backup único y sin tocar hooks ajenos | 2 | hecho |
| F5 | Empujar cambios en vivo por WebSocket (snapshot + eventos) | 2 | hecho |
| F6 | Adoptar sesiones sin hooks leyendo transcripts recientes | 2 | hecho |
| F7 | Oficina en canvas, una sala/color por cuenta, personajes animados por estado | 3a | hecho (web); falta envoltorio de escritorio (3b) |
| F8 | Avisos cuando un agente espera input/permiso o termina un turno largo (sonido, notificación del sistema, contador en el título); recordatorio único si se demora | 4 | hecho |
| F9 | Lanzar agentes: elegir cuenta + carpeta, terminal embebida; siempre con `CLAUDE_CONFIG_DIR` explícito (nunca `claude` sin cuenta) | 5 | hecho (falta probar con `claude` real) |
| F10 | Contexto restante por agente y límites del plan (5h/7d) por cuenta, vía `statusLine` envolvente | 6 | hecho (falta probar con Claude Code real) |
| F13 | Oficina viva: los agentes entran y salen por la puerta, caminan, se sientan, hacen descansos, se duermen y su escritorio refleja la herramienta en uso | 3d | hecho |
| F14 | Los personajes nunca salen de la sala de su cuenta (aislamiento visible) | 3d | hecho |
| F15 | Ambiente: ciclo día/noche por la hora real, ventanas, reloj, mascota | 3d | hecho |
| F11 | Sub-agentes/teammates como personajes propios | futuro | idea |
| F12 | Panel de lista por cuenta con estado y herramienta; nombre de la sala visible | 3a | hecho |

## No funcionales
- **Multiplataforma**: macOS (principal), Linux y, si es viable, Windows.
- **Rendimiento**: hook sin runtime (binario Rust); servidor residente liviano; app ~10 MB (Tauri).
- **El hook nunca estorba a Claude**: ante cualquier fallo sale en silencio con código 0, timeout < 1 s.
- **Seguridad**: servidor solo en `127.0.0.1`; token en `~/.colmena/server.json` (0600); WebSocket valida
  token y `Origin`; lanzar agentes = ejecución de comandos, por eso exige token.
- **No destructivo**: nunca editar un `settings.json` que no se entiende; backup del original una sola vez.
- **Aislamiento por diseño**: ninguna operación mezcla cuentas ni usa una cuenta por defecto implícita.
- **Privacidad**: los eventos no salen de la máquina. Nada se envía a servicios externos.

- **Lanzar es ejecutar comandos**: el cliente solo elige cuenta (conocida) y carpeta (absoluta, existente); el binario y sus argumentos salen del entorno del servidor (`COLMENA_CLAUDE_BIN`, `COLMENA_CLAUDE_ARGS`). Máximo 16 terminales vivos. Todo exige token.
- **Línea de estado del usuario intacta**: su salida y su código de salida pasan sin cambios, aunque Colmena esté caído; restaurable al original.
- **Sonido y notificaciones apagados por defecto**; se activan con un gesto del usuario.
- **Verificación multiplataforma por CI**: cada commit corre en macOS, Linux y Windows.

## Restricciones y supuestos
- Desarrollo en un contenedor Linux sin WebKit: Tauri no compila ahí; el núcleo sí. La verificación
  de escritorio y con cuentas reales se hace en la Mac del usuario.
- Arte: pack externo con licencia clara para personajes y escenario (candidato: LimeZu
  "Modern Interiors/Office"; **licencia sin verificar**, descarga probablemente manual desde itch.io).
- Formato de hooks/payload de Claude Code tomado de conocimiento previo, **sin probar contra una sesión real**.
