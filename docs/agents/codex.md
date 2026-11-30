# Set up Codex

Read [environment](../environment.md). For a trusted project, merge this entry into
`.codex/config.toml`; for personal scope use `~/.codex/config.toml` (or the configured
`CODEX_HOME`). Preserve existing settings and do not duplicate the table.

```toml
[mcp_servers.tinydocs]
command = "/absolute/path/tinydocs"
args = ["-mcp-stdio", "-db", "/absolute/path/knowledge.db"]
```

For HTTP, use this alternative entry, not a combination of both transports:

```toml
[mcp_servers.tinydocs]
url = "http://127.0.0.1:8081/mcp"
```

Merge the [policy](../templates/repository-policy.md) into root `AGENTS.md`.
Inspect `AGENTS.override.md` and resolve conflicting instructions with the user;
do not delete an override just to make the setup appear successful.

If approved, copy the [skill](../templates/tinydocs-skill/SKILL.md) to
`.agents/skills/tinydocs/SKILL.md` or `~/.agents/skills/tinydocs/SKILL.md`.
Use `/skills` or mention `$tinydocs` where supported. Open a session that has loaded
the new configuration, inspect `/mcp`, and complete [verification](../verification.md).

No hook, token or local OAuth service is required. Consult installed help and
current official docs when client behavior differs:
[MCP](https://developers.openai.com/codex/extend/mcp),
[AGENTS.md](https://developers.openai.com/codex/agent-configuration/agents-md),
[skills](https://developers.openai.com/codex/skills).
