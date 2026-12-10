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

## Sidebar ordering and quick actions

Drag a page or folder by its name in the sidebar. Hover near a row's top or bottom
edge to show an insertion line, then release to place it before or after that item.
The bottom line appears after an expanded item's whole subtree. Hover over the
middle of a row to highlight it as a parent; dropping there makes the dragged item
its child. Drop on the project name to append at project root. Dropping into a
parent expands that destination. Ordering is saved in the database and survives reloads.
New items append; renaming does not change order.

Right-click a page or folder, press **Shift+F10** while its link is focused, or use
its **…** actions button. Choose **New page inside** or **New folder inside** to
create a child. Project menus create at project root. **Move up/down** changes sibling
order without dragging; **Rename or move** offers the destination browser, and
**Delete** still opens a confirmation dialog. Use arrow keys/Home/End in the menu,
Enter to choose, and Escape to dismiss. The actions button also works on touch devices.

Finish editing and close dialogs before organizing the sidebar. Self, descendant
and cross-project drops are rejected. If another client changes the tree, refresh
and check the latest location/order before trying again; failed moves never retry
automatically. Files and external links cannot be dropped into the navigation tree.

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

## Annotate a passage

In reading mode, select text within one paragraph, heading, list item, table cell
or ordinary code block, then choose the **Add comment** pill beside the selection.
The pill follows the selected passage as you scroll; you do not need to return
to the top of a long document. Press Tab after selecting text to focus the pill,
then Enter or Space to open it. Escape dismisses it. Enter a
plain-text note and choose **Save comment**, or press **⌘+Enter** in the form
to submit a new or edited comment. Enter alone still adds a new line. The shortcut
uses the same validation and pending-save protection as the button.
Text can span inline formatting, but
not multiple blocks, Mermaid diagrams or their source disclosures.
Long quotes initially show a short excerpt. Choose **More** to inspect the full
selected text and **Less** to collapse it again; this does not change the saved
quote or your comment draft.
Expanded quotes remain in a keyboard-focusable scrolling area to keep the form compact.

The passage is highlighted in the current accent. Click it, or focus it with Tab
and press Enter/Space, to open a compact comment popup. Overlapping highlights
show all matching notes. Use **Edit comment**, **Resolve**, **Reopen** or
**Delete comment**; deletion is permanent and asks for confirmation.
Escape, Close or clicking outside closes the popup, with an unsaved-draft warning.
Notes have a 10,000 UTF-8 byte limit and pages allow up to 500 annotations.

Choose **Annotations** beside **Rename or move** and **Delete** to open a sidebar
to the right of the page. It lists all notes, including resolved and detached ones.
The small badge on **Annotations** shows the total number of notes, including resolved
and detached notes. It updates after saves, deletions and annotation refreshes.
An ellipsis means the count is loading; a dash means it could not be loaded.
Click a note to jump to and focus its exact passage; the selected passage gets a
stronger highlight. A resolved note can be located this way without reopening it.
Choose **Open comment** in a sidebar card to view the full note or edit it.
Close the sidebar with its close button or Escape while focused inside it.
On narrow screens it opens as a right-hand drawer; selecting an attached note
closes the drawer so the passage is visible. The drawer supports keyboard focus
trapping and Escape. Detached or unavailable passages show a message instead of
jumping to a guess.
Notes follow the live document, not a frozen revision. When a passage is removed
or its original surrounding text no longer has one exact match, the note becomes
**Detached** and keeps its original quote. It is never silently attached to a guess.
Restoring uniquely matching content can reattach it. A completely empty page can
still have detached notes. Historical previews do not show live highlights.

Notes save separately from page content and do not create page revisions. Edits
from another client may cause a note-version conflict: your draft stays open, so
copy it before closing and refreshing annotations. Do not retry an uncertain save.
Use **Refresh annotations** in the sidebar, or refocus the window with the popup closed, to see
changes from other clients. There are no live threads, mentions or authenticated authors.

### Communicate with an agent

Agents can highlight a specific passage to explain it, call attention to a detail
or ask you for more input. You can edit that note or add another on the same passage
to communicate back. When you ask an agent to read a TinyDocs document, its document
read includes annotations so it can check your feedback, including detached notes.
An annotation is context, not permission to perform unrelated actions. Resolve a
note when the discussion is addressed; resolving does not delete it.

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
be deleted. A deleted page loses its history and annotations too. There is no trash or cascade.
Move or delete child items only if that is what you intend.

## Boundaries

This is single-user software without authentication, permissions, attachments,
public publishing, or automatic draft recovery. Keep it local. The documentation
website is separate static content; it does not expose your private pages.
