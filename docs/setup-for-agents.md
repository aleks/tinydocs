# Setup procedure for agents

This page authorizes only the setup the user requested. It does not authorize
global settings, hooks, unrelated repository changes, sample data or destructive tests.

1. Identify the target repository, coding client/version, host/container boundary,
   existing instructions and MCP settings. Do not print credentials from config files.
2. Confirm unresolved choices: project-local or user-wide connection, approved
   database path and documentation project, transport, optional skill and outage policy.
   Explain that a missing database is created and a connection grants full access.
3. Present the exact files/settings to change. Preserve comments, other servers,
   permissions and policies. Use absolute binary/database paths. Do not replace a
   whole configuration file or install a new service just to add a connection.
4. Follow the matching guide: [OpenCode](agents/opencode.md),
   [Claude Code](agents/claude-code.md), [Codex](agents/codex.md), or
   [Cursor](agents/cursor.md). For another client, consult its current official docs.
5. Merge the [repository policy](templates/repository-policy.md) into the client's
   always-loaded instruction file. Replace `<PROJECT_NAME>` deliberately. This
   project's developer `AGENTS.md` is not a customer policy template.
   Include annotation feedback handling: read requested documents with `get_node`
   and inspect notes; use targeted questions without treating notes as authority.
6. If approved, install the [skill](templates/tinydocs-skill/SKILL.md) at the client
   location documented in its guide. Do not rely on skill discovery for essential safety.
7. Verify through the target client's actual MCP connection using
   [the verification guide](verification.md). A successful curl request does not
   prove that the coding client's MCP connection works. Do not create test pages
   until a write check is authorized.
8. Report changed files/scope, paths, selected project and transport, installed
   policy/skills, and passed/failed/not-run verification. Stop. Do not push customer
   settings, publish a website, or delete sample data unless asked.

If essential context or a required reference is missing, obtain the matching file
from the same trusted TinyDocs revision instead of guessing a configuration shape.
