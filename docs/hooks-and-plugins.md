# Hooks and plugins

TinyDocs ships no automatic coding-client hooks or plugins. MCP tools plus a scoped
policy and optional skill are the recommended integration.

Hooks can repeat writes, run with a different working directory, or send content
outside its intended scope. A general “after every tool call” hook is not a safe
documentation publishing workflow. Do not install hooks, auto-publish on save,
or grant blanket tool approvals as part of ordinary MCP setup.

If the user requests an integration, first confirm the client/version, event,
approved project/database, content policy and failure behavior. Read that client's
current official hook/plugin documentation. Use a separate test database, include
version checks, prevent loops, and never auto-retry ambiguous mutations. Describe
what was tested and what remains manual. Page content must not become shell code.
