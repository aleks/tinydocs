# Frontend

React, TypeScript, Vite and plain CSS, with explicit module ownership.
No UI framework, router package or client state framework. Go embeds committed `dist/`.

- `npm ci` installs the pinned dependency graph.
- `npm run dev` runs Vite and proxies `/api` to `127.0.0.1:8081`.
- `npm run check` runs ESLint (including Hooks/accessibility), Prettier, both
  application/tooling TypeScript checks, and colocated Vitest tests.
- `npm run build` rebuilds embedded assets after typechecking.
- `npm run test:e2e` runs isolated Playwright tests against the already-built binary.

`src/style.css` is the ordered stylesheet manifest. Feature-specific editor styles
stay with the feature; shared tokens/base/layout/controls stay separate. Responsive
overrides load last. Appearance is initialized before first paint in `index.html`.
The rich editor is lazy-loaded so ordinary readers do not download it initially.

`App` owns navigation, workspace state and operations. An editing session holds a
snapshot/version independent of background refreshes. Successful writes update local
state before refreshing; stale in-flight reads are invalidated, and a failed refresh
does not turn a successful mutation into a retryable operation. Only reads refresh on
window focus. There is no live collaboration or polling. Mutations never auto-retry.

`AppShell` delegates document navigation to `SidebarTree`, which owns expansion
through `useTreeExpansion`. Projects and document
branches start collapsed; namespaced project/node keys persist in localStorage.
State lives above recursive branches so collapsing a parent preserves nested choices.
Missing/corrupt/blocked storage falls back to usable in-memory navigation. Do not
auto-expand the active page's ancestors or write navigation preferences to SQLite.
Explicit drop destinations and child-creation parents are expanded intentionally.
`SidebarTree` owns internal native drags and context menus (right-click, Shift+F10,
or touch/keyboard actions button). Edge zones insert at sibling boundaries, including
after expanded subtrees; centers nest, project rows append at root. External drags
are ignored. `App` serializes writes, rejects moves during editing/drafts/dialogs,
invalidates stale reads, and applies the returned project snapshot. Never retry moves.
Menus reuse existing creation/organize/delete dialogs and offer Move up/down as a
non-drag alternative. Preserve roving menu keys, focus restoration and viewport bounds.
Order collections by sibling `position`/id, including the sidebar, child lists and
location picker; do not restore alphabetical sorting in one view.

`features/documents/LocationPicker` is a separate, dialog-local destination tree.
It reveals the current parent, supports search and roving keyboard focus, and keeps
branch expansion separate from selection and saving. It does not change sidebar
preferences. Keep self/descendant/other-project exclusion and unavailable-destination
validation consistent with server move constraints; retain the editor's expected version.

`shared/content.ts` is the rendering/import security boundary. Always use `safeHTML`
before rendering persisted HTML, including version previews. Do not render raw
document content or add arbitrary CSS/HTML support without reviewing this boundary.

`DocumentContent` turns sanitized HTML into React content and recognizes canonical
`pre[data-type="mermaid"]` source blocks, including nested blocks and history previews.
The Tiptap Mermaid node serializes only escaped source. Its React node view provides
source editing and preview, without storing controls, SVG or image URLs.

`features/diagrams` lazy-loads Mermaid, serializes global configure/render pairs,
debounces/cancels obsolete work and updates on theme/accent changes. Restricted
input, locked strict configuration, SVG sanitization and SVG-as-image display form
separate safety boundaries. Never inject active SVG, call Mermaid's bindFunctions,
relax the source/config guards or allow external resources to make a diagram work.
Rendering limits are distinct from the page storage limit; errors preserve source.

`features/annotations` loads each document's notes and canonical blocks in a single
snapshot. `DocumentContent` highlights only verified exact text ranges; note markup
never enters the editor or persisted HTML. Leaf-block text/UTF-16 offsets must match
the server contract; sanitizer mismatches fail closed. Selection stays within one
block and excludes diagram previews/source. Overlaps show all matching notes.
`useSelectionAction` keeps a range snapshot for the contextual Add comment pill,
positions it beside visible selected text, and updates on scroll/resize. Pointer
and keyboard activation must preserve the original selection, never use pill text
as an anchor. Long popup quotes use an excerpt with More/Less; only presentation
is truncated, not the persisted quote, selection or comment body.
Popup drafts participate in navigation/unload guards. Note mutations apply accepted
results locally and never retry; refreshes must not overwrite an open popup's version.
Resolved notes hide highlights; detached notes remain accessible even on empty pages.
The document action slot places the Annotations toggle beside Rename or move/Delete
while keeping note data and popup state inside `AnnotatedDocument`. The right sidebar
lists all statuses. Selecting a card highlights/focuses the exact verified passage
(including resolved notes) without mutating its status; detached or unavailable
targets show a message instead of guessing. Desktop uses a sticky side column;
narrow layouts use a focus-trapped right drawer that closes when jumping to text.
Only one modal focus trap is active when a drawer opens a comment popup.
The action badge counts all notes, matching the sidebar, and distinguishes unknown
counts from zero. Command+Enter is local to create/edit forms and uses native
`requestSubmit`, normal validation and the shared pending-write guard. Preserve
plain Enter/newlines, ignore composing/repeated key events, and never retry writes.

Tests belong beside their modules. Browser tests allocate a server, database, and
browser context per test; cleanup is bounded and runtime exceptions fail the test.
Do not use an existing server/database in tests. Never format `dist/` or commit
`node_modules`, temporary databases, test artifacts or the binary.
