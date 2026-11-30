# TinyDocs

A small, local documentation workspace. Organize knowledge into **projects → folders
→ pages**, with folders and pages nested inside either. Written in Go with an
embedded React frontend, in the same stack and visual language as TinyTickets.

## Run

Requires Go **1.26+**. To rebuild the frontend, use Node **22.13+** and npm.

```sh
make build
./tinydocs
# Open http://127.0.0.1:8081
```

The built binary includes the frontend; Node is not needed to run it. Data lives
in `~/.tinydocs/tinydocs.db`, separate from TinyTickets. No sample data is inserted.

```sh
./tinydocs -addr 127.0.0.1:9001 -db ./notes.db
./tinydocs -version
```

**This is a single-user, local application with no authentication.** Do not expose
it directly to the internet or an untrusted network. Loopback binding is the default.
It does not provide Confluence-style permissions or real-time collaborative editing.

## Write and organize

- Create a project, then add pages and folders. Both can contain child items.
- Use **Rename or move** to reorganize within a project. Cycles and cross-project
  parents are rejected by the server.
- **Edit page** opens a direct-manipulation rich-text editor (Tiptap/ProseMirror).
  Format headings, bold/italic/underline/strike, links, bullet/numbered/task lists,
  quotes, inline/block code, tables, and dividers. Undo/redo and Markdown-style
  input shortcuts are supported. Table actions appear when your cursor is in a table.
- Click **Save page** or press **⌘/Ctrl+S**. Saves are explicit, not automatic.
  Unsaved edits prompt before navigation or closing the tab. Unsaved content is held
  in memory, not persisted across a browser crash. Reading-mode task boxes are
  non-editable; edit the page to change them.
- **History** previews saved versions. **Restore to editor** lets you review an
  old version before saving it as a new version. History is never rewritten.
- Stale saves/deletes return a conflict instead of overwriting newer content. Your
  editor remains open; copy your draft, reload, compare, and apply it deliberately.
- Search titles and page text across projects from the sidebar. Page/project URLs
  are deep-linkable and browser Back/Forward works.
- Match TinyTickets with light/dark mode and Sage, Slate, Lavender, Clay or Sand.
  Preferences use the same `theme` / `accent` localStorage keys (per browser origin),
  never the database.
- Deletion requires confirmation and only works on empty containers. Deleting a page
  also deletes its history. There is no trash or automatic cascade.

## Development

```sh
npm --prefix web ci
go run .                         # API + committed embedded assets on :8081
npm --prefix web run dev         # Vite on :5173; proxies /api to :8081
make check                       # frontend checks/build, Go lint/build/tests, browser tests
```

Install Chromium once if needed: `cd web && npm exec -- playwright install chromium`.
Tests start isolated servers with new temporary SQLite databases, never your workspace.
`make test` is Go-only; `make lint-go` runs formatting, vet and pinned Staticcheck.
Frontend assets must finish building **before** Go compilation because Go embeds
`web/dist`. Commit regenerated assets and the npm lockfile, not binaries or databases.

## Structure

```text
main.go                       CLI, embedded files, graceful HTTP lifecycle
internal/store/               SQLite, tree validation, version checks, revision history
internal/httpapi/             same-origin JSON HTTP API and embedded file server
web/src/app/                  application composition, shell and hash routing
web/src/features/documents/   hierarchy, listings, dialogs, version history
web/src/features/editor/      lazy-loaded Tiptap editor
web/src/shared/               domain/API types, safe HTML and reusable UI
web/src/styles/               TinyTickets theme tokens, layout and responsive CSS
```

React 19 + TypeScript + Vite + plain CSS, Lucide icons, `database/sql` + pure-Go
`modernc.org/sqlite`, and standard-library HTTP match TinyTickets. Shared modal,
appearance controls, tokens and control styles are deliberately isolated for a
future shared library; TinyTickets itself has not been modified or coupled to this
app. Rich document HTML is sanitized at every read/editor-import boundary.

The JSON API is under `/api`: `GET /workspace`, `POST /projects`,
`PATCH|DELETE /projects/{id}`, `POST /nodes`, `PATCH|DELETE /nodes/{id}`, and
`GET /nodes/{id}/revisions`. Node updates send the current full node including
`version`, and deletes require `?version=N`. IDs are never reused. Writes are not
automatically retried. Pages are limited to 1 MB of HTML; titles to 300 UTF-8 bytes.

For backup, stop the application and copy the database (and any remaining `-wal` /
`-shm` files together), or use SQLite's online backup command. Do not copy only the
main database file while it is running in WAL mode. Keep backups private: pages
are not encrypted. Future work could add attachments, import/export, permissions,
MCP access, or collaboration; these are not part of this initial version.
