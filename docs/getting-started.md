# Get started

## Build

Use Go 1.26+ and Node 22.13+ with npm. In a trusted TinyDocs source checkout:

```sh
make build
./tinydocs
```

Open `http://127.0.0.1:8081`. The compiled binary contains the frontend; Node is not
needed when running it. The default private database is `~/.tinydocs/tinydocs.db`.
The app does not insert demo data automatically.

## Create your first page

1. Select **New project** and enter a name.
2. Add a folder if you need another grouping level, or choose **New page**.
3. Select **Edit page**. Write a title and a short explanation.
4. Select text and use the formatting toolbar, or try Markdown-style typing shortcuts.
5. Choose **Save page**, then reload to verify the saved result.

Use **New child page** for deeper context. Keep a parent page useful as an overview
rather than putting every detail in one long document.
In reading mode, select a passage and choose **Add comment** beside it to leave a highlighted
note. Open **Annotations** beside **Rename or move** to check reader or agent
feedback in the right sidebar; click a note to jump to its passage.

## Connect another client

The running app serves JSON at `/api` and MCP at `/mcp`. For a local stdio client:

```sh
/absolute/path/tinydocs -mcp-stdio -db /absolute/path/knowledge.db
```

Read [Agent setup](setup-for-agents.md) before changing client settings. Use
absolute paths and a deliberate database choice. A missing database is created.

## Know the limits

This is an unauthenticated local, single-user app. Keep it off untrusted networks.
Saves are explicit; unsaved drafts are not crash-persistent. There is no collaborative
draft editing, attachments or Markdown file import. See [the user guide](user-guide.md).
