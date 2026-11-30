# TinyDocs development

- Keep this app independent from sibling TinyTickets. Preserve the shared stack,
  compact UI, exact theme tokens, accessibility and responsive behavior.
- Track work using TinyTickets MCP when available. Discover project/epic IDs rather
  than hardcoding; reuse the existing TinyDocuments project for future TinyDocs work.
  Create Todo work then claim it atomically. Keep task descriptions as specifications;
  append progress and verification in work logs, and use structured review handoffs.
- Keep reusable UI and tokens isolated for later library extraction. Do not perform
  the cross-app extraction without a request.
- `make check` is the full verification suite. Go-only: `make test`, `make lint-go`.
  Frontend: `npm --prefix web run check`, `npm --prefix web run build`.
- Never run frontend asset builds concurrently with Go builds/tests. Go embeds
  `web/dist`; rebuild and commit it after UI changes. Use Prettier for source formatting.
- Test against isolated temporary databases, never local workspace databases.
- Never silently retry a write. Preserve editor snapshots and optimistic versions;
  sanitize all HTML at read and editor-import boundaries. Do not add cascade deletion.
- Store browser appearance preferences in localStorage, not SQLite.
- Use conventional commits. Do not commit binaries, dependencies, databases or traces.
