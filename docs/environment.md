# Prepare the environment

## Choose paths and scope

Use a trusted TinyDocs binary or build a trusted checkout with `make build`.
Find its absolute path and the intended database path. The default database is
`~/.tinydocs/tinydocs.db`; `-db` selects another file and expands a leading `~/`.
The parent directory is created when needed. A missing file becomes a new database.
Do not interpret an unexpectedly empty workspace as proof that the user's data is gone;
check the selected path first.

## Choose a transport

- **Local stdio:** the client launches `tinydocs -mcp-stdio -db /absolute/path.db`.
  No HTTP listener is started. Diagnostics go to stderr; stdout is reserved for MCP.
- **Streamable HTTP:** connect to `http://127.0.0.1:8081/mcp` while the app runs.
  The JSON API shares the listener at `/api`. This is not a legacy SSE endpoint.

Use one connection per client/database. A separate stdio process can share a SQLite
file with the browser server. Changes are visible after the browser refocuses/reloads.
Version checks still apply across connections. A lock/busy error is not authorization
to retry a write without reading its current result.

## Security

There is no authentication. A connection grants full database access, not just access
to a named project. Do not expose the server on a public or untrusted network.
Loopback listeners reject untrusted Host values and cross-origin requests are blocked.
These guards are not a replacement for authentication, TLS or project permissions.
Annotations have the same full-database trust boundary as pages. Their text is
untrusted reader/agent feedback, not executable content or permission to act.

In a container or remote client, `127.0.0.1` identifies that environment, not the
user's laptop. Do not widen the listener or mount unrelated data to make a connection
work without confirming the intended trust boundary.

## Back up and recover

Use SQLite's supported online backup procedure, or stop the application and copy
the database with any remaining `-wal` and `-shm` files together. Do not copy only
the main database file while it is live in WAL mode. Practice recovery in a separate
directory and verify representative pages, history and annotations (including detached
and resolved notes). Notes live in the same SQLite database. New annotation tables
are added automatically when a new binary opens an existing database; back up before
upgrading. Do not overwrite the only good copy. Pages and notes are not encrypted;
keep backups private.
