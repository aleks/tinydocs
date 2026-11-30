# Verify an agent connection

## Read-only first

1. Run `tinydocs -version`; confirm the intended binary. This does not open a database.
2. In the target client, inspect connection state and list the TinyDocs tools.
   Expect the 12 names listed in [the reference](reference.md).
3. Call `get_workspace`; identify the approved project by name and confirm its ID.
4. Call `get_node` for an existing approved page, or `search_documents` for an
   agreed term. An empty workspace is a valid result, but check the database path.
5. Read `tinydocs://reference` if the client exposes MCP resources.

No pages, projects or revisions need to be created for this verification.
If the client cannot be operated from the current session, state that limitation
and ask the user to run the checks. Do not report an untested connection as connected.

## Optional approved write check

Only when authorized, create a clearly named scratch page in the approved project.
Read its version, update one field, read it back, then inspect its history. A stale
version should fail without losing the current content. Deletion is a separate
permanent action: obtain approval, inspect children/history, then send `confirm:true`
and the current version. Never clean up other scratch pages based only on their name.

## Diagnose without causing more damage

- Missing tools: check binary path/version and reconnect through the client's supported UI.
- Empty workspace: inspect the exact database path and host/container scope.
- HTTP failure: confirm the app is running and that the endpoint is `/mcp`, not `/api`.
- Conflict: preserve the proposal, read the current document, compare and ask before overwrite.
- Interrupted write: read to reconcile; do not blindly repeat it.
- Database busy: avoid concurrent writes and inspect current state before a new attempt.

Do not modify SQLite directly to make an integration appear to work.
