# Contexto

## Setup de Claude Code del usuario (fuente: su post de LinkedIn, borrador)
- Tres cuentas en una sola Mac: personal, trabajo, cliente.
- Una carpeta de config por cuenta vía `CLAUDE_CONFIG_DIR`: `~/.claude-personal`, `~/.claude-trabajo`,
  `~/.claude-cliente`, con alias `claude-personal`, `claude-trabajo`, `claude-cliente`.
- Cada carpeta tiene su login, settings, skills, plugins, MCPs e historial. Nada se mezcla.
- Existe un `~/.claude` compartido con reglas transversales (formato de commits, estilo de escritura,
  firma en comentarios de GitHub). Lo específico va en el `CLAUDE.md` de cada cuenta.
- El comando `claude` pelado está pisado por un alias que solo recuerda cuál usar.
- Cada instancia imprime una línea al arrancar (`[personal] cargado`).
- Herramienta de worktrees/agentes: **Orca** (reemplazó a Conductor, que ya no se usa).
  Se desconoce si Orca respeta `CLAUDE_CONFIG_DIR`: verificar.
- Principio rector: **el aislamiento es por diseño, no por disciplina.**

## Repo `vaastvault` / `vaastvault-notes`
El usuario dijo que ahí está su configuración. `gastonri/vaastvault-notes` (privado) NO era accesible
desde la sesión de la nube. Nunca se leyó. Pendiente: dar acceso (Settings → Connectors en claude.ai)
o conectar la Mac por Remote Control. Si contiene reglas/convenciones propias, revisarlas.

## Análisis de pixel-agents (v. clonada en la sesión, mayo-dic 2026)
- Convierte sesiones de Claude Code en personajes de una oficina. VS Code extension + `npx pixel-agents`.
- Integración: hooks de Claude Code que hacen POST a un servidor local (Fastify + WS) + fallback leyendo
  transcripts JSONL. Consentimiento explícito y backup antes de editar `settings.json`.
- Capas: `core/` (protocolo) → `server/` → `webview-ui/` (React+Canvas) y `adapters/vscode/`.
- Estado en `~/.pixel-agents/`. Puente de `statusLine` para leer límites de uso y contexto.
- **Limitación clave: asume UNA cuenta.** `os.homedir()/.claude` fijo en ~10 archivos; no hay ninguna
  referencia a `CLAUDE_CONFIG_DIR`. Con el setup del usuario no vería sus sesiones ni instalaría hooks.
- Arte de terceros (JIK-A-4, Metro City): no se copia.
