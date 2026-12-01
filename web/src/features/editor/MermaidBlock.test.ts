import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { expect, it } from 'vitest'
import { MermaidNode } from './MermaidBlock'
import { safeHTML } from '../../shared/content'

it('round trips escaped Mermaid source without storing preview markup', () => {
  const source = 'flowchart TD\n  A["A & B"] --> B["<script> is text"]'
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [StarterKit, MermaidNode],
    content:
      '<p>Before</p><pre data-type="mermaid"><code>flowchart TD\n A --&gt; B</code></pre><p>After</p>',
  })
  try {
    editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize)
    editor.commands.updateAttributes('mermaid', { source })
    const html = editor.getHTML()
    expect(html).toContain('<pre data-type="mermaid"><code>')
    expect(html).toContain('&amp;')
    expect(html).not.toMatch(/<svg|<img|<textarea/)
    editor.commands.setContent(safeHTML(html))
    expect(editor.getJSON().content?.find((n) => n.type === 'mermaid')?.attrs?.source).toBe(source)
    expect(editor.getHTML()).toContain('<p>After</p>')
  } finally {
    editor.destroy()
  }
})

it('distinguishes plain code from Mermaid blocks and supports source undo/redo', () => {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [StarterKit, MermaidNode],
    content:
      '<pre><code>flowchart TD\n A --&gt; B</code></pre><pre data-type="mermaid"><code>flowchart TD\n C --&gt; D</code></pre>',
  })
  try {
    expect(editor.getJSON().content?.map((n) => n.type)).toEqual(['codeBlock', 'mermaid'])
    editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize)
    editor.commands.updateAttributes('mermaid', { source: 'sequenceDiagram\n Alice->>Bob: Hello' })
    editor.commands.undo()
    expect(editor.getJSON().content?.find((n) => n.type === 'mermaid')?.attrs?.source).toContain(
      'C --> D',
    )
    editor.commands.redo()
    expect(editor.getJSON().content?.find((n) => n.type === 'mermaid')?.attrs?.source).toContain(
      'sequenceDiagram',
    )
  } finally {
    editor.destroy()
  }
})
