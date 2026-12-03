---
name: tinydocs-development
description: Develop and verify TinyDocs itself. Use for Go, React, JSON API, MCP, static documentation or integration changes in the TinyDocs source repository.
---

# Develop TinyDocs

Read `AGENTS.md`, `CONTRIBUTING.md`, `web/README.md`, and `site/README.md` from the
target TinyDocs checkout. This skill is for contributors, not general page authors.

1. Inspect repository status and existing tests. Preserve unfamiliar work and demo data.
2. Keep store validation shared between HTTP and MCP. Preserve partial-update and
   version semantics. Test stale writes, restore, hierarchy rules and permanent deletion.
   Keep annotation mutations separate from page revisions. Test canonical text/UTF-16
   anchors, conservative detached states, atomic reattachment, note versions, API/MCP
   parity and reader/agent feedback discovery on document reads.
3. Keep React state, shared API types, UI controls, feature styles and responsive
   overrides in their documented modules. Sanitize every rich HTML render/import.
4. Run `make fmt-go`, frontend source formatting when changed, and `make check`.
   It includes pinned Go analysis, race tests, frontend checks/build, isolated browser
   checks, OpenAPI drift checks and static-site checks. Do not overlap frontend asset
   writes with Go compilation. Never use a user's database or running app for tests.
5. Update API/MCP reference, generated OpenAPI, website and agent templates together.
   Do not configure a user's clients, install hooks or enable deployment implicitly.
6. Commit relevant sources, tests, docs, lockfiles and embedded `web/dist` with a
   conventional message. Exclude binaries, databases, dependencies and test artifacts.
7. Report accurate verification and known limits. Never hide failed/not-run checks.
