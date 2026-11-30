# Set up OpenCode V2

First read [Prepare the environment](../environment.md) and run configuration
commands from the intended repository. Prefer project scope; use `--global` only
when the user wants this connection in every project.

## Local stdio

```sh
opencode mcp add tinydocs -- /absolute/path/tinydocs -mcp-stdio -db /absolute/path/knowledge.db
opencode mcp list
```

Equivalent project `opencode.jsonc` entry (merge; do not replace existing settings):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "tinydocs": {
        "type": "local",
        "command": ["/absolute/path/tinydocs", "-mcp-stdio", "-db", "/absolute/path/knowledge.db"],
      },
    },
  },
}
```

## HTTP alternative

While TinyDocs is running, use this instead of the stdio registration:

```sh
opencode mcp add tinydocs --url http://127.0.0.1:8081/mcp
opencode mcp list
```

TinyDocs has no OAuth service or API credential. No sign-in is required for this
local unauthenticated server. Do not invent an API key or expose it publicly.

## Policy, skill and verification

Merge the [policy](../templates/repository-policy.md) into the target repository's
`AGENTS.md`. If approved, copy [the skill](../templates/tinydocs-skill/SKILL.md) to
`.opencode/skills/tinydocs/SKILL.md`; for user-wide installation use
`~/.config/opencode/skills/tinydocs/SKILL.md` instead. `@tinydocs` loads it explicitly.
Keep the essential scope and safety rules in always-loaded instructions.

OpenCode watches configuration and skill files. Use `/reload` if a reload is needed;
do not restart the service just to apply settings. Use `/mcps` and
`opencode mcp list` to inspect the connection, then perform the
[read-only verification](../verification.md) through the agent.

Sources: [V2 MCP](https://opencode.ai/v2/docs/mcp-servers),
[V2 skills](https://opencode.ai/v2/docs/skills). The V2 shape is `mcp.servers`,
not server entries directly under `mcp`. Examples describe setup, not a claim
that your client has already been configured or tested.
