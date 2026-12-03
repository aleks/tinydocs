# TinyDocs

A small, local documentation workspace. Organize knowledge into **projects,
folders and pages**, with folders and pages nested inside either. Write in a visual
rich-text editor, search your knowledge, and keep immutable saved versions.

## Run

Build with Go **1.26+**, Node **22.13+** and npm:

```sh
make build
./tinydocs
# Open http://127.0.0.1:8081
```

The binary embeds its React frontend. Node is not needed at runtime. Data lives in
`~/.tinydocs/tinydocs.db`; no sample data is automatically inserted.

```sh
./tinydocs -addr 127.0.0.1:9001 -db ./knowledge.db
./tinydocs -version
./tinydocs -mcp-stdio -db /absolute/path/knowledge.db
```

**Single-user and local, with no authentication.** Do not expose the app, API or
MCP to an untrusted network. A connection can access the entire selected database.

## Features

- Projects, recursive folders and child pages; stable URLs and breadcrumbs.
- Rich-text headings, emphasis, links, lists/tasks, quotes, code, tables and dividers.
- Editable Mermaid source blocks with live, theme-aware diagram previews and history support.
- Text annotations with highlighted passages, comment popups, resolved/detached notes and API/MCP reader–agent feedback.
- Explicit saves, keyboard shortcuts and unsaved-navigation warnings.
- Saved page history and restoration as a new revision; stale-write protection.
- Workspace search, safe within-project moves and non-cascading confirmed deletion.
- Five accent palettes, light/dark mode and responsive keyboard-accessible layout.
- A documented JSON API and MCP over stdio or stateless Streamable HTTP.

Pages store HTML, not Markdown. Typing shortcuts work; full Markdown paste/file
import and Markdown export are not implemented. Drafts are memory-only. There is
no real-time collaboration, attachments, trash, permissions or public page publishing.

## Read and connect

- [User guide](docs/user-guide.md)
- [API and MCP reference](docs/reference.md), [OpenAPI](docs/openapi.json)
- [Agent setup](docs/setup-for-agents.md), [client guides and skills](docs/README.md)
- [Security, paths and backups](docs/environment.md)
- [Contributing and quality gates](CONTRIBUTING.md)

The API is at `/api`; the MCP endpoint is `/mcp`. The running binary serves its
OpenAPI at `/api/openapi.json`. Versioned writes preserve omitted fields and reject
stale updates. Never blindly retry a mutation after an interrupted response.

## Documentation website

```sh
npm --prefix site run dev
# Open http://127.0.0.1:4174
```

The site is standalone static documentation. It does not connect to an application
database. Build with `npm --prefix site run build`; publish only `site/dist/` after
approval. No deployment is enabled. See [site/README.md](site/README.md).

## Develop

```sh
npm --prefix web ci
npm --prefix web exec -- playwright install chromium
go run .                         # App + API + MCP on :8081
npm --prefix web run dev         # Vite, proxies API to :8081
make check                       # Full CI-equivalent verification
```

Go: standard-library HTTP, `database/sql`, pure-Go SQLite, official MCP Go SDK.
Frontend: React 19, TypeScript, Vite, plain CSS, Lucide, Tiptap/ProseMirror and lazy-loaded Mermaid.
No UI or client-state framework. Shared controls, appearance and types are isolated
for reuse. See [web/README.md](web/README.md) for ownership and test-fixture rules.

`make check` includes OpenAPI drift checks, frontend lint/format/types/unit tests,
sequential frontend/Go builds, pinned Go analysis, race tests, isolated app browser
tests and static-site checks/browser tests. Go-only commands are `make test` and
`make lint-go`. Commit rebuilt `web/dist`, not binaries or local databases.
