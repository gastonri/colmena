# Fase 2b: validar los hooks contra Claude Code real (en tu Mac)

**Objetivo:** confirmar que Claude Code ejecuta nuestro hook con el formato y el entorno que asumimos.
Se hace con una **cuenta de prueba aislada**: no se toca ninguna de tus tres cuentas reales.

**Qué asumimos y hay que confirmar**
1. Claude Code ejecuta el hook con `CLAUDE_CONFIG_DIR` en el entorno.
2. El JSON por stdin trae `session_id`, `hook_event_name`, `cwd` y `transcript_path`
   (y `tool_name` en `PreToolUse`).
3. Los eventos `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Notification`,
   `Stop` y `SessionEnd` existen y llegan.
4. El formato de `settings.json` que escribimos (`hooks.<Evento>[].hooks[]` con `type: command`) es válido.
5. El hook no frena ni rompe a Claude.

Tiempo estimado: 15 minutos.

## 0. Requisitos
- Rust (https://rustup.rs) y `git`.
- `jq` (opcional, para leer el JSON): `brew install jq`.

## 1. Compilar
```bash
git clone https://github.com/gastonri/colmena && cd colmena
cargo test                      # esperado: todo verde
cargo build --release
```
Los binarios quedan en `target/release/` (`colmena-server` y `colmena-hook` deben estar juntos).

## 2. Crear la cuenta de prueba
```bash
mkdir -p ~/.claude-colmena-test
CLAUDE_CONFIG_DIR=~/.claude-colmena-test claude
```
Dentro de Claude Code: `/login` y entrá con la cuenta que quieras usar para probar. Salí con `/exit`.

> Tip: si en tu setup `claude` pelado está pisado por un alias, usá `command claude` o la ruta completa.

## 3. Ver qué cuentas detecta Colmena
```bash
./target/release/colmena-server status
```
Debe listar `colmena-test` con `hooks:no`, junto con tus otras cuentas (también `hooks:no`).
**Nunca uses `install-hooks` sin `--account colmena-test` en esta prueba.**

## 4. Instalar los hooks SOLO en la cuenta de prueba
```bash
./target/release/colmena-server install-hooks --account colmena-test --dry-run   # solo muestra
./target/release/colmena-server install-hooks --account colmena-test             # pide confirmar: s
cat ~/.claude-colmena-test/settings.json                                          # revisalo a ojo
```
Esperado: 7 eventos con un comando que apunta a `colmena-hook`, y el comando entre comillas.

## 5. Levantar el servidor con registro de eventos crudos
En una terminal aparte (déjala abierta):
```bash
COLMENA_LOG_EVENTS=/tmp/colmena-eventos.jsonl ./target/release/colmena-server
```
Imprime el puerto. El token y el puerto quedan en `~/.colmena/server.json`.

## 6. Usar Claude Code con la cuenta de prueba
En otra terminal:
```bash
cd ~/algun-proyecto-de-prueba
CLAUDE_CONFIG_DIR=~/.claude-colmena-test claude
```
Hacé esto, en orden:
1. Pedile algo que use una herramienta, por ejemplo: `listá los archivos de esta carpeta` (dispara `PreToolUse`/`PostToolUse`).
2. Pedile algo que necesite permiso, por ejemplo: `creá un archivo prueba.txt` y **no respondas** al aviso unos segundos (debería disparar `Notification`).
3. Aprobá o rechazá, y esperá a que termine la respuesta (`Stop`).
4. Salí con `/exit` (`SessionEnd`).

## 7. Verificar
**a) Estado en vivo**, mientras la sesión corre:
```bash
PORT=$(jq -r .port ~/.colmena/server.json); TOK=$(jq -r .token ~/.colmena/server.json)
curl -s -H "Authorization: Bearer $TOK" localhost:$PORT/api/agents | jq
```
Esperado: `account_id: "colmena-test"`, `status` cambia entre `working`, `waiting` e `idle`.

**b) Eventos crudos**:
```bash
jq -c '{ev: .payload.hook_event_name, cfg: .config_dir, sid: .payload.session_id[0:8],
        tool: .payload.tool_name, cwd: .payload.cwd, tr: (.payload.transcript_path != null)}' /tmp/colmena-eventos.jsonl
```

## 8. Checklist
Marcá cada punto y anotá el resultado.

| # | Qué comprobar | Esperado | Resultado |
|---|---------------|----------|-----------|
| 1 | `cfg` (config_dir) no es `null` y apunta a `~/.claude-colmena-test` | sí | |
| 2 | Aparecen los 7 eventos (o anotá cuáles faltan) | sí | |
| 3 | `session_id` presente y estable durante la sesión | sí | |
| 4 | `PreToolUse` trae `tool_name` | sí | |
| 5 | `transcript_path` presente y bajo `~/.claude-colmena-test/projects/` | sí | |
| 6 | `Notification` llega al pedir un permiso, y `status` pasa a `waiting` | sí | |
| 7 | `Stop` deja el agente en `idle` | sí | |
| 8 | Claude no se nota más lento ni muestra errores de hook | sí | |
| 9 | Con el servidor apagado, Claude funciona normal (el hook falla en silencio) | sí | |
| 10 | Una sesión iniciada **antes** de instalar hooks aparece igual (respaldo por transcript, `source: transcript`) | sí | |

Para el punto 9: parar el servidor (`Ctrl+C`), usar Claude un minuto, volver a levantarlo.

## 9. Si algo no coincide
- Guardá `/tmp/colmena-eventos.jsonl` (borrá antes prompts o rutas privadas si lo vas a compartir).
- Revisá en `docs/DECISIONS.md` y `docs/HANDOFF.md` qué supuestos dependen de eso.
- Casos típicos:
  - **`cfg` es `null`:** el hook no recibe la variable. El respaldo por `transcript_path` debería
    seguir etiquetando la cuenta; confirmalo en `account_id`.
  - **Faltan eventos:** puede cambiar el nombre según la versión de Claude Code (`claude --version`).
  - **Claude avisa que `settings.json` es inválido:** copiá el mensaje exacto; el formato escrito está en
    `crates/core/src/installer.rs` (`entry()`).

## 10. Limpieza
```bash
./target/release/colmena-server uninstall-hooks --account colmena-test
rm -f /tmp/colmena-eventos.jsonl        # contiene prompts y rutas
```
`uninstall-hooks` deja `settings.json` idéntico al original. El backup queda en
`~/.claude-colmena-test/settings.json.colmena.backup`.

## 11. Qué me tenés que traer
El checklist completo (sección 8), la versión (`claude --version`) y las discrepancias del punto 9.
Con eso ajusto el código y pasamos a la Fase 3.
