# Set up Claude Code

Use a local Claude Code client and first read [environment](../environment.md).
From the intended repository, add a private project connection:

```sh
claude mcp add --transport stdio --scope local tinydocs -- /absolute/path/tinydocs -mcp-stdio -db /absolute/path/knowledge.db
claude mcp get tinydocs
claude mcp list
```

`local` is private to this project; `project` shares `.mcp.json`; `user` applies
across projects. Select the scope deliberately. Do not commit personal absolute
paths to shared settings or grant blanket approvals.

For HTTP, register this instead:

```sh
claude mcp add --transport http --scope local tinydocs http://127.0.0.1:8081/mcp
```

Merge the [policy](../templates/repository-policy.md) into `CLAUDE.md`, preserving
existing instructions. If an approved policy already lives in `AGENTS.md`, use an
explicit `@AGENTS.md` import rather than duplicating it.

If approved, copy the [skill](../templates/tinydocs-skill/SKILL.md) to
`.claude/skills/tinydocs/SKILL.md` (project) or
`~/.claude/skills/tinydocs/SKILL.md` (personal). Load it with `/tinydocs` where supported.
Inspect the connection with `/mcp` and run [verification](../verification.md).

Check the installed CLI help if syntax differs. This guide does not configure
Claude Desktop connectors or install hooks. Sources:
[MCP](https://code.claude.com/docs/en/mcp),
[memory](https://code.claude.com/docs/en/memory),
[skills](https://code.claude.com/docs/en/skills).
