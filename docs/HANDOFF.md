# Handoff (leer primero si retomás)

**Última actualización:** fin de Fase 2. Commits locales: `508fe22` (Fase 1), `6f54bdb` (Fase 2).

## Dónde vive el trabajo
`/home/user/colmena` en un contenedor efímero de Claude Code en la nube. **No está en GitHub todavía.**
Si el contenedor se recicla, se pierde: el primer paso es crear el repo remoto y hacer push.

## Qué se pidió (resumen del usuario, en español)
Revisar su setup de Claude Code (3 cuentas, `CLAUDE_CONFIG_DIR`), revisar pixel-agents, y hacer
"el nuestro" multi-cuenta, de escritorio (macOS/Linux/Windows), mejor rendimiento que TypeScript
→ Rust + Tauri. Nombre provisorio, pack de arte externo. Documentar avance para no perder el trabajo.

## Estado
- Hecho y probado (14 tests + prueba punta a punta con 3 cuentas falsas): cuentas, eventos, store,
  servidor HTTP/WS con token y Origin, hook, instalador/desinstalador, watcher de transcripts.
- No existe UI ni empaquetado. Tauri no compila en el contenedor (falta WebKit).
- **No probado:** hooks contra Claude Code real; macOS; Windows; `vaastvault-notes` nunca leído.

## Cómo verificar que todo sigue sano
```bash
cd colmena && cargo test        # esperado: todo verde (14 tests)
```
Prueba manual con cuentas falsas: ver `README.md` (usar `HOME` y `COLMENA_HOME` temporales).

## Pendientes que requieren al usuario
- Nombre y dueño del repo en GitHub, conectado a la sesión.
- Acceso a `gastonri/vaastvault-notes` o conexión a su Mac.
- Probar hooks reales en su Mac; descargar el pack de arte (itch.io) y confirmar licencia.
- Confirmar cómo se comporta Orca con `CLAUDE_CONFIG_DIR`.

## Reglas de trabajo acordadas
- Español rioplatense en la conversación. Sin guiones largos en textos para humanos (regla de escritura del usuario).
- No tocar `settings.json` reales sin consentimiento explícito; no subir nada a GitHub sin que el repo esté indicado.
- Commits con la firma de atribución que indique el entorno de la sesión.
