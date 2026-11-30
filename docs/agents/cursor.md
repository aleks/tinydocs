# Set up Cursor

Read [environment](../environment.md). Merge this entry into project
`.cursor/mcp.json`; use `~/.cursor/mcp.json` only for approved personal scope.

```json
{
  "mcpServers": {
    "tinydocs": {
      "type": "stdio",
      "command": "/absolute/path/tinydocs",
      "args": ["-mcp-stdio", "-db", "/absolute/path/knowledge.db"]
    }
  }
}
```

For HTTP, replace that server entry with:

```json
{
  "mcpServers": {
    "tinydocs": { "url": "http://127.0.0.1:8081/mcp" }
  }
}
```

Preserve other servers and do not commit personal paths to shared settings.
Merge the [policy](../templates/repository-policy.md) into `AGENTS.md`, or use an
always-applied `.cursor/rules/tinydocs.mdc` rule with this frontmatter:

```yaml
---
description: Use the approved TinyDocs documentation workspace safely
alwaysApply: true
---
```

Choose one policy location. Keep essential rules in its body; a link is not an
automatic import. The [skill](../templates/tinydocs-skill/SKILL.md) can be read as
an additional reference; this guide does not assume a particular Cursor skill loader.
Inspect the MCP server, approval state and active rules in your installed version,
then perform [verification](../verification.md).

Cloud/remote agents cannot reach a laptop's loopback service. Do not expose the
unauthenticated app to solve that limitation. Sources:
[MCP](https://cursor.com/docs/context/mcp), [rules](https://cursor.com/docs/context/rules).
