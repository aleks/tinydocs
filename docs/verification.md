# Verify the setup

## 1. Check without changing data

Ask the agent:

```text
Check the TinyDocs connection without changing data.
Discover its tools and call get_workspace.
Identify this repository's approved project.
Explain the version, conflict and outage rules. Do not write anything.
```

1. Run `tinydocs -version`; confirm the intended binary. This does not open a database.
2. In the target client, inspect connection state and list the TinyDocs tools.
   Compare the tool names with [the reference](reference.md#mcp), including five annotation tools.
3. Call `get_workspace`; identify the approved project by name and confirm its ID.
4. Call `get_node` for an existing approved page, or `search_documents` for an
   agreed term. An empty workspace is a valid result, but check the database path.
5. Read `tinydocs://reference` if the client exposes MCP resources.
6. On document reads, inspect `annotations` for reader feedback and `annotation_blocks`
   for canonical selectable text. Empty arrays are valid. `list_annotations` with
   `status:open` can discover feedback in the approved project; follow pagination.

No pages, projects or revisions need to be created for this verification.
If the client cannot be operated from the current session, state that limitation
and ask the user to run the checks. Do not report an untested connection as connected.

## 2. Optional write check

Only when authorized, create a clearly named scratch page in the approved project.
Read its version, update one field, read it back, then inspect its history. A stale
version should fail without losing the current content. Deletion is a separate
permanent action: obtain approval, inspect children/history, then send `confirm:true`
and the current version. Never clean up other scratch pages based only on their name.
If annotation writes are also approved, add a note on a unique quote using the
document version, read it back through `get_node`, and edit/resolve it with its own
annotation version. Verify stale edits fail. Do not delete the note without approval.

## 3. Check a fresh session

Start a new session in the target repository. Ask the agent to identify the
approved project and explain the version, conflict and outage rules. Load the
optional skill explicitly if installed. Check which instruction files took effect.

## Troubleshoot

- Missing tools: check binary path/version and reconnect through the client's supported UI.
- Empty workspace: inspect the exact database path and host/container scope.
- HTTP failure: confirm the app is running and that the endpoint is `/mcp`, not `/api`.
- Conflict: preserve the proposal, read the current document, compare and ask before overwrite.
- Interrupted write: read to reconcile; do not blindly repeat it.
- Database busy: avoid concurrent writes and inspect current state before a new attempt.

Do not modify SQLite directly to make an integration appear to work.

## Completion report

Record the client and version, configuration scope, changed files, transport,
binary and database locations, confirmed project, installed policy, and optional skill.
List successful checks, failed checks, and checks not run.
State whether enforcement is installed. List any remaining user actions.
Do not include secrets in the report.
