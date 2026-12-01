import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { TableKit } from '@tiptap/extension-table'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  List,
  ListOrdered,
  ListChecks,
  Quote,
  Link,
  Minus,
  Table,
  Undo2,
  Redo2,
  Check,
  X,
  Workflow,
} from 'lucide-react'
import { api } from '../../shared/api'
import { safeHTML } from '../../shared/content'
import type { DocNode, Revision } from '../../shared/types'
import { DEFAULT_MERMAID_SOURCE, MermaidBlock } from './MermaidBlock'

export function PageEditor({
  node,
  initial,
  saved,
  cancel,
  onDirty,
  onBusy,
}: {
  node: DocNode
  initial?: Revision
  saved: (node: DocNode) => void
  cancel: () => void
  onDirty: (dirty: boolean) => void
  onBusy: (busy: boolean) => void
}) {
  const [title, setTitle] = useState(initial?.title || node.title)
  const [html, setHTML] = useState<string | null>(null)
  const [saving, setSaving] = useState(false),
    [error, setError] = useState('')
  const [linkOpen, setLinkOpen] = useState(false),
    [linkURL, setLinkURL] = useState('')
  const baseline = useRef<string | null>(null)
  const saveRef = useRef<() => void>(() => {})
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault()
        saveRef.current()
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, HTMLAttributes: { rel: 'noopener noreferrer' } },
      }),
      Placeholder.configure({ placeholder: 'Start writing, or use the toolbar to add something…' }),
      TableKit.configure({ table: { resizable: false } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      MermaidBlock,
    ],
    content: safeHTML(initial?.content ?? node.content),
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: 'document-body editor-content',
        role: 'textbox',
        'aria-label': 'Page content',
        'aria-multiline': 'true',
      },
    },
    onUpdate: ({ editor }) => setHTML(editor.getHTML()),
  })
  if (editor && baseline.current === null) baseline.current = editor.getHTML()
  const dirty = !!initial || title !== node.title || (html !== null && html !== baseline.current)
  useEffect(() => {
    onDirty(dirty)
  }, [dirty, onDirty])
  useEffect(() => {
    editor?.setEditable(!saving)
  }, [editor, saving])

  async function save() {
    if (!editor || saving || !title.trim() || !dirty) return
    setSaving(true)
    onBusy(true)
    setError('')
    try {
      const next = await api.updateNode({ ...node, title, content: editor.getHTML() })
      onDirty(false)
      saved(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your page')
    } finally {
      setSaving(false)
      onBusy(false)
    }
  }

  function tool(label: string, icon: ReactNode, run: () => void, active = false, disabled = false) {
    return (
      <button
        type="button"
        className={`editor-tool ${active ? 'active' : ''}`}
        aria-label={label}
        title={label}
        aria-pressed={active}
        disabled={saving || disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={run}
      >
        {icon}
      </button>
    )
  }
  if (!editor) return <p role="status">Loading editor…</p>
  saveRef.current = () => {
    void save()
  }
  return (
    <section className="page-editor" aria-label="Page editor">
      <div className="page-heading">
        <div>
          <div className="eyebrow">EDITING PAGE</div>
          <p className="muted">Your words, without the clutter.</p>
        </div>
        <div className="heading-actions">
          <button className="button secondary" disabled={saving} onClick={cancel}>
            <X size={14} />
            Cancel
          </button>
          <button
            className="button primary"
            disabled={saving || !title.trim() || !dirty}
            onClick={() => void save()}
          >
            <Check size={14} />
            {saving ? 'Saving…' : 'Save page'}
          </button>
        </div>
      </div>
      {error && (
        <div className="inline-error" role="alert">
          {error}. Your draft is still open; copy it before reloading if you need to compare
          versions.
        </div>
      )}
      {initial && (
        <div className="notice">
          Restoring version {initial.version}. Review the content and save to create a new version.
        </div>
      )}
      <div className="editor-sheet">
        <div className="editor-toolbar" role="group" aria-label="Formatting">
          <select
            aria-label="Text style"
            value={
              editor.isActive('heading', { level: 1 })
                ? '1'
                : editor.isActive('heading', { level: 2 })
                  ? '2'
                  : editor.isActive('heading', { level: 3 })
                    ? '3'
                    : 'p'
            }
            disabled={saving}
            onChange={(e) => {
              if (e.target.value === 'p') editor.chain().focus().setParagraph().run()
              else
                editor
                  .chain()
                  .focus()
                  .toggleHeading({ level: Number(e.target.value) as 1 | 2 | 3 })
                  .run()
            }}
          >
            <option value="p">Paragraph</option>
            <option value="1">Heading 1</option>
            <option value="2">Heading 2</option>
            <option value="3">Heading 3</option>
          </select>
          <span className="toolbar-divider" />
          {tool(
            'Bold',
            <Bold size={16} />,
            () => editor.chain().focus().toggleBold().run(),
            editor.isActive('bold'),
          )}
          {tool(
            'Italic',
            <Italic size={16} />,
            () => editor.chain().focus().toggleItalic().run(),
            editor.isActive('italic'),
          )}
          {tool(
            'Underline',
            <Underline size={16} />,
            () => editor.chain().focus().toggleUnderline().run(),
            editor.isActive('underline'),
          )}
          {tool(
            'Strikethrough',
            <Strikethrough size={16} />,
            () => editor.chain().focus().toggleStrike().run(),
            editor.isActive('strike'),
          )}
          {tool(
            'Inline code',
            <Code size={16} />,
            () => editor.chain().focus().toggleCode().run(),
            editor.isActive('code'),
          )}
          <span className="toolbar-divider" />
          {tool(
            'Bullet list',
            <List size={16} />,
            () => editor.chain().focus().toggleBulletList().run(),
            editor.isActive('bulletList'),
          )}
          {tool(
            'Numbered list',
            <ListOrdered size={16} />,
            () => editor.chain().focus().toggleOrderedList().run(),
            editor.isActive('orderedList'),
          )}
          {tool(
            'Task list',
            <ListChecks size={16} />,
            () => editor.chain().focus().toggleTaskList().run(),
            editor.isActive('taskList'),
          )}
          {tool(
            'Quote',
            <Quote size={16} />,
            () => editor.chain().focus().toggleBlockquote().run(),
            editor.isActive('blockquote'),
          )}
          <span className="toolbar-divider" />
          {tool(
            'Insert link',
            <Link size={16} />,
            () => {
              setLinkURL(editor.getAttributes('link').href || '')
              setLinkOpen(!linkOpen)
            },
            editor.isActive('link'),
          )}
          {tool(
            'Code block',
            <span className="code-tool">{'{ }'}</span>,
            () => editor.chain().focus().toggleCodeBlock().run(),
            editor.isActive('codeBlock'),
          )}
          {tool('Insert table', <Table size={16} />, () =>
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          )}
          {tool(
            'Insert Mermaid diagram',
            <Workflow size={16} />,
            () =>
              editor
                .chain()
                .focus()
                .insertContent([
                  { type: 'mermaid', attrs: { source: DEFAULT_MERMAID_SOURCE } },
                  { type: 'paragraph' },
                ])
                .run(),
            editor.isActive('mermaid'),
          )}
          {tool('Divider', <Minus size={16} />, () =>
            editor.chain().focus().setHorizontalRule().run(),
          )}
          <span className="toolbar-divider" />
          {tool(
            'Undo',
            <Undo2 size={16} />,
            () => editor.chain().focus().undo().run(),
            false,
            !editor.can().undo(),
          )}
          {tool(
            'Redo',
            <Redo2 size={16} />,
            () => editor.chain().focus().redo().run(),
            false,
            !editor.can().redo(),
          )}
        </div>
        {linkOpen && (
          <form
            className="link-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (!linkURL || /^(https?:\/\/|mailto:|#)/i.test(linkURL)) {
                if (linkURL)
                  editor.chain().focus().extendMarkRange('link').setLink({ href: linkURL }).run()
                else editor.chain().focus().unsetLink().run()
                setLinkOpen(false)
              }
            }}
          >
            <label>
              Link URL
              <input
                aria-label="Link URL"
                placeholder="https://…"
                value={linkURL}
                onChange={(e) => setLinkURL(e.target.value)}
              />
            </label>
            <button className="button secondary" type="submit">
              Apply
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Close link editor"
              onClick={() => setLinkOpen(false)}
            >
              <X size={14} />
            </button>
            <small>Use https://, http://, mailto: or #. Leave empty to remove.</small>
          </form>
        )}
        {editor.isActive('table') && (
          <div className="table-tools" role="group" aria-label="Table actions">
            {[
              ['Add row', () => editor.chain().focus().addRowAfter().run()],
              ['Add column', () => editor.chain().focus().addColumnAfter().run()],
              ['Delete row', () => editor.chain().focus().deleteRow().run()],
              ['Delete column', () => editor.chain().focus().deleteColumn().run()],
              ['Delete table', () => editor.chain().focus().deleteTable().run()],
            ].map(([label, run]) => (
              <button
                key={String(label)}
                className="text-button"
                disabled={saving}
                onClick={run as () => void}
              >
                {String(label)}
              </button>
            ))}
          </div>
        )}
        <div className="editor-document">
          <input
            className="page-title-input"
            aria-label="Page title"
            placeholder="Untitled page"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={300}
            disabled={saving}
          />
          <EditorContent editor={editor} />
        </div>
        <div className="editor-status">
          <span role="status">
            {saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'No changes'} · Version {node.version}
          </span>
          <span>
            {editor.getText().trim().split(/\s+/).filter(Boolean).length} words{' '}
            <span className="save-hint">· ⌘ / Ctrl + S to save</span>
          </span>
        </div>
      </div>
    </section>
  )
}
