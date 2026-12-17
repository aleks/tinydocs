# Hooks and plugins

## Status

TinyDocs ships no automatic coding-client hooks or plugins. MCP tools plus a scoped
policy and optional skill are the recommended integration.

## Required checks

Hooks can repeat writes, run with a different working directory, or send content
outside its intended scope. A general “after every tool call” hook is not a safe
publishing workflow. Do not install hooks, auto-publish on save,
or grant blanket tool approvals as part of ordinary MCP setup.

If the user requests an integration, first confirm the client/version, event,
approved project/database, content policy and failure behavior. Read that client's
current official hook/plugin documentation.

## Use supported client mechanisms

**OpenCode V2:** use a server plugin. Context hooks and session instruction entries
can restore guidance. Tool and permission hooks can check supported execution paths.
See the [plugin guide](https://opencode.ai/v2/docs/build/plugins) and
[server API](https://opencode.ai/v2/docs/build/plugins/server).

**Claude Code:** use `SessionStart` for restored context and `PreToolUse` for
supported pre-execution checks. Use `Stop` only for a bounded final check.
Prevent repeated stop checks from creating an endless loop.
See the [hook reference](https://code.claude.com/docs/en/hooks).

**Codex and Cursor:** check the installed client's official extension documentation.
Do not copy OpenCode plugin code or Claude Code hook JSON into another client.
The setup guides in this directory configure instructions, not enforcement.

## Cover alternative write paths

An edit-tool check does not cover shell writes.
Also consider scripts, delegated agents, code-execution tools, and external tools.
Do not classify arbitrary shell commands as safe with a simple text search.
Document any write path that the integration cannot check.

Hooks are not a substitute for filesystem, network, or database access controls.
TinyDocs has no per-project authorization.
Use separate databases when environments need separate access.

## Select failure behavior

Keep read-only diagnosis available. Stop writes if the current version or
project cannot be verified. Prevent event loops. After a conflict or interrupted
response, preserve proposed changes and read the current state before proceeding.
Never pass workspace content to a shell.

## Test before distribution

Use an isolated database and temporary client settings. Check two concurrent
sessions, stale versions, missing tools, duplicate events and outages. Verify
that unrelated content stays intact. Report any untested paths.

Next: [Verify the setup](verification.md).
