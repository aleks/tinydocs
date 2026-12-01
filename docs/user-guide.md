# Use TinyDocs

## Start and organize

Run `tinydocs` and open `http://127.0.0.1:8081`. Create a project, then add a page
or folder. Both pages and folders can contain child items. Select an item in the
sidebar or follow its breadcrumb trail. Browser Back/Forward and copied page URLs work.
Sidebar projects, folders and parent pages start collapsed. Use their chevrons to
expand or collapse them; opening a page does not expand its ancestors automatically.
Your browser remembers expanded branches in localStorage, including nested choices
when you close and reopen a parent. These preferences are not stored in the database.

Use **Rename or move** to browse the destination tree within the same project.
Expand folders or pages with their chevrons, or search for a location by name/path.
The current location is revealed when the dialog opens. Select a row and check the
full **Move to** path before choosing **Save changes**. Browsing does not move the
document. Use arrow keys to navigate, and Enter or Space to select a destination.
Choose **Project root** to move an item out of a folder or parent page.
The item and its descendants keep their stable URLs. You cannot move an item under
itself or a descendant, or move it to another project. Search titles and page text
from the sidebar; clear the search to return to your current location.

## Write and save

Select **Edit page**. The title and content are directly editable. Use the toolbar
for headings, bold/italic/underline/strike, inline code, bullet/numbered/task lists,
quotes, links, code blocks, tables and dividers. Table row/column/delete actions
appear while your cursor is inside a table. Empty link URLs remove the selected link.

Select **Save page** or press **⌘/Ctrl+S**. Saves are explicit, not automatic.
Navigation and tab-closing guards warn about unsaved edits. Drafts are memory-only:
a browser crash or forced close can lose them. Copy important unsaved work before
reloading or comparing a conflict. Reading-mode task checkboxes are disabled;
enter editing mode to change and save them.

### Markdown

Typing shortcuts such as `# `, `- `, `> ` and `**bold**` can turn into formatting.
This is not a Markdown source editor. Full-document Markdown paste conversion,
`.md` file dropping/import, and Markdown export are not implemented. Pages are stored
as HTML. Pasting rich HTML uses the supported editor schema and sanitization.

## Mermaid diagrams

In **Edit page**, choose **Insert Mermaid diagram**. Replace the example in its
**Mermaid source** area; the preview updates as you type. For example:

```mermaid
flowchart TD
  A[Draft] --> B[Review]
  B --> C[Published]
```

Choose **Save page** to keep the source. Reading mode and history previews render
the diagram too; **Mermaid source** below a diagram lets you inspect/copy its text.
Diagrams follow the current theme and accent. Generated SVG is never saved as page
content. Use the block's Remove diagram button to delete it while editing.

Invalid syntax produces an error without discarding the source or surrounding
content. You can save an unfinished diagram and correct it later. Regular code
blocks are not converted automatically. This does not add Markdown document import.

Previews support flowcharts/graphs, sequences, class/state/ER diagrams, Gantt, pie,
journey, gitGraph, mindmap and timeline. Keep diagrams small: at most 20,000 characters,
250 lines and 200 edges. Use plain labels, not configuration directives, YAML
frontmatter, interactive links, URLs, images/icons, HTML, math or custom styles.
Oversized output is also rejected. See [the API/MCP reference](reference.md#mermaid-blocks)
for the canonical HTML form and rendering limits when authoring through integrations.

## History and conflicts

**History** lists saved page versions. Select a version to preview it, then choose
**Restore to editor**, review the draft and save. The old record stays intact; the
save creates another version. API/MCP restore also appends a version and keeps location.

If another editor saved or moved the page, your stale save is rejected. The editor
keeps your draft open. Copy it, read the current page, compare and apply the intended
changes deliberately. A conflict is not a reason to force an overwrite. Workspace
data refreshes on window focus; refocus/reload after changes through another client.
There is no real-time collaborative cursor or shared draft session.

## Appearance and deletion

Use the sidebar footer for light/dark mode and Sage, Slate, Lavender, Clay or Sand.
Preferences stay in this browser origin's localStorage, not the document database.

Deletion is permanent and requires confirmation. Containers with children cannot
be deleted. A deleted page loses its history too. There is no trash or cascade.
Move or delete child items only if that is what you intend.

## Boundaries

This is single-user software without authentication, permissions, attachments,
public publishing, or automatic draft recovery. Keep it local. The documentation
website is separate static content; it does not expose your private pages.
