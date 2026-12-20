# Contributing to TinyDocs

Use Go **1.26+** and Node **22.13+** (or a supported newer release). Runtime is a
single Go binary with embedded frontend assets and SQLite; Node is build tooling only.

```sh
npm --prefix web ci
npm --prefix web exec -- playwright install chromium
make check
```

## Quality gates

| Area                  | Command                                     | Checks                                                                                     |
| --------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Go formatting         | `make fmt-check-go`                         | All first-party `.go` files, including root tests; excludes generated/vendor/dependencies. |
| Go formatting (write) | `make fmt-go`                               | Apply gofmt to those same files.                                                           |
| Go analysis           | `make lint-go`                              | Formatting, vet and pinned Staticcheck (no global installation).                           |
| Go tests              | `make test`                                 | Race-enabled tests and vet, excluding dependencies in node_modules.                        |
| React / TypeScript    | `npm --prefix web run check`                | ESLint, React Hooks/accessibility rules, Prettier, app/tooling typechecks, Vitest.         |
| Embedded frontend     | `npm --prefix web run build`                | Typecheck and Vite production output.                                                      |
| Browser               | `npm --prefix web run test:e2e`             | Isolated Chromium tests against the already-built binary.                                  |
| API contract          | `node scripts/generate-openapi.mjs --check` | Committed OpenAPI matches its source.                                                      |
| Static docs           | `npm --prefix site run check`               | Deterministic build, local links/anchors/assets, output safety and preview tests.          |
| Docs browser          | `npm --prefix site run test:browser`        | Root/subpath, desktop/mobile, light/dark, keyboard and overflow.                           |

`make check` runs the full sequence and is the CI gate. **Never build frontend
assets concurrently with Go compilation/tests.** Go reads `web/dist` during embedding.
Browser tests create temporary databases and dynamic loopback servers per test.
MCP tests cover HTTP and real stdio protocol traffic, tool errors and reference resources.
No test should read or mutate an existing app/demo database.

## Development

```sh
go run .                    # Embedded app, API and /mcp on :8081
npm --prefix web run dev    # Vite, API proxy to :8081
npm --prefix site run dev   # Separate static documentation preview on :4174
```

See [web/README.md](web/README.md) for module/style ownership and fixtures, and
[site/README.md](site/README.md) for documentation authoring. Keep shared controls,
theme tokens and API types isolated. Do not add a UI framework or state framework
for incidental changes. Keep HTML rendering behind `safeHTML`.

## API, MCP and releases

Update shared store validation, transport tests, [the reference](docs/reference.md)
and OpenAPI together. MCP tools call the same store operations as the HTTP API.
Use expected versions; preserve omitted fields; never retry mutations automatically.
Add regression tests for stale versions, nonempty deletes, unknown input and untrusted
origins. Stored document content is untrusted data, even when a coding agent wrote it.
Annotations are separate versioned records, not editor HTML. Keep document reads
consistent with their notes/text blocks, canonical UTF-16 offsets aligned across
Go and browser code, and anchor reconciliation atomic with page saves/restores.
Test ambiguous/missing passages, detached notes, overlaps, note conflicts, cascaded
annotation cleanup on page deletion, and plain-text rendering. Agents must see
reader feedback in `get_node`; update usage skills and MCP instructions together.

```sh
node scripts/generate-openapi.mjs
make build VERSION=v0.1.0 REVISION=<commit>
./tinydocs -version
```

Without overrides the binary reports Go module/VCS metadata, with `dev` for checkout
builds. `-version` does not open a database. Do not claim a release was published
unless it was. The Check workflow runs tests. The separate Publish documentation
workflow deploys only the [static site](site/README.md) from `main`.

Use conventional commits. Include source, tests, docs, dependency lockfiles and
rebuilt `web/dist`. Do not commit binaries, databases, dependencies or browser traces.
Do not restart a user's app to validate a new binary. Use temporary instances instead.
