# Choose an approach

## Compare the approaches

| Approach          | Use when                                                              | Limit                                                                            |
| ----------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| MCP over stdio    | A local coding client can launch a trusted binary.                    | Client needs filesystem access to the approved database.                         |
| MCP over HTTP     | The local browser server is already running.                          | Unauthenticated full-database access; keep the listener trusted.                 |
| JSON HTTP API     | A script or integration needs explicit requests.                      | Handle version conflicts and ambiguous writes yourself.                          |
| Repository policy | The agent should know the approved documentation scope every session. | Instructions are not access controls.                                            |
| Optional skill    | Reusable detailed read/write/restore procedures are useful.           | A skill may load only when relevant; essential safety must remain always active. |

## Select the scope

Prefer project-local connection settings and a short always-loaded policy. Install
a skill only when approved. Do not configure duplicate HTTP and stdio connections
to the same database, blanket tool approvals, or undocumented automatic hooks.
Discover the approved project with `get_workspace`. Confirm ambiguous names.

## Understand the limits

TinyDocs is a knowledge store, not a task ownership or work-claim system. A page's
version prevents stale overwrites; it does not reserve the page for one agent.
Annotations support focused reader/agent communication, not task assignment.
Read requested documents with `get_node` to check notes; agents can leave questions
on specific passages without changing the document itself.

## Select an outage policy

**Stop mode:** pause dependent changes until the connection works. Allow
read-only diagnosis and setup repair.

**Continue mode:** with approval, keep a short summary of proposed changes.
Read current versions on recovery and compare before writing. Never bypass
the service by editing SQLite directly.

Next: [Prepare the environment](environment.md).
