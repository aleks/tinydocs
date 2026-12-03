# TinyDocs documentation

TinyDocs is a local documentation workspace with projects, nested folders, child
pages, rich-text editing, diagrams, text annotations, search and saved versions.

## Read

- [Getting started](getting-started.md): build the app and create your first page.
- [Use the application](user-guide.md): organize, edit, annotate, save, restore and review Markdown support.
- [API and MCP reference](reference.md): operations, fields, error handling and safety.
- [OpenAPI contract](openapi.json): machine-readable HTTP schema, also served by the binary.
- [Prepare the environment](environment.md): paths, transports, security and backups.
- [Set up an agent](setup-for-agents.md): scoped, reversible configuration procedure.
- [Agent approaches](approaches.md): choose MCP, HTTP, policy and skills deliberately.
- [Verify an integration](verification.md): read-only checks and optional approved writes.
- [Hooks and plugins](hooks-and-plugins.md): boundaries and safer defaults.
- [Contributing](../CONTRIBUTING.md): developer commands and required checks.
- [Documentation website](../site/README.md): build and preview the standalone site.

## Client guides

- [OpenCode V2](agents/opencode.md)
- [Claude Code](agents/claude-code.md)
- [Codex](agents/codex.md)
- [Cursor](agents/cursor.md)

## Templates

- [Repository policy](templates/repository-policy.md): merge into existing instructions.
- [TinyDocs skill](templates/tinydocs-skill/SKILL.md): read, write, annotate, check reader feedback and restore safely.
- [TinyDocs development skill](templates/tinydocs-development-skill/SKILL.md): optional contributor workflow.

No template is installed automatically. A client connection can access its entire
database; a project name or agent instruction is not an authorization boundary.
