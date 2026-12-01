import { useEffect, useId, useState } from 'react'
import { Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Trash2, Workflow } from 'lucide-react'
import { MermaidDiagram } from '../diagrams/MermaidDiagram'

export const DEFAULT_MERMAID_SOURCE =
  'flowchart TD\n  A[Start] --> B{Ready?}\n  B -->|Yes| C[Continue]\n  B -->|No| D[Review]'

// Only source is serialized. Node-view controls and generated SVG never enter
// persisted documents, clipboard HTML, saved revisions or API/MCP payloads.
export const MermaidNode = Node.create({
  name: 'mermaid',
  group: 'block',
  atom: true,
  defining: true,
  draggable: true,
  priority: 200,
  addAttributes() {
    return { source: { default: '', rendered: false } }
  },
  parseHTML() {
    return [
      {
        tag: 'pre[data-type="mermaid"]',
        getAttrs: (element) => ({ source: element.textContent || '' }),
      },
    ]
  },
  renderHTML({ node }) {
    return ['pre', { 'data-type': 'mermaid' }, ['code', node.attrs.source || '']]
  },
})

function MermaidBlockView({ node, editor, updateAttributes, deleteNode }: NodeViewProps) {
  const id = useId()
  const [editable, setEditable] = useState(editor.isEditable)
  useEffect(() => {
    const update = () => setEditable(editor.isEditable)
    editor.on('update', update)
    return () => {
      editor.off('update', update)
    }
  }, [editor])
  const source = typeof node.attrs.source === 'string' ? node.attrs.source : ''
  return (
    <NodeViewWrapper className="mermaid-editor" contentEditable={false}>
      <div className="mermaid-editor-heading">
        <span>
          <Workflow size={15} />
          Mermaid diagram
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label="Remove Mermaid diagram"
          title="Remove diagram"
          disabled={!editable}
          onClick={() => {
            if (editor.isEditable) deleteNode()
          }}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="mermaid-editor-body">
        <label className="mermaid-editor-label" htmlFor={id}>
          Mermaid source
        </label>
        <textarea
          className="mermaid-source-input"
          id={id}
          value={source}
          spellCheck={false}
          disabled={!editable}
          onChange={(event) => {
            if (editor.isEditable) updateAttributes({ source: event.target.value })
          }}
        />
        <p className="mermaid-editor-help">
          Use plain Mermaid syntax. Preview updates as you type; Save page keeps the source.
        </p>
        <span className="mermaid-editor-label">Preview</span>
        <MermaidDiagram source={source} showSource={false} />
      </div>
    </NodeViewWrapper>
  )
}

export const MermaidBlock = MermaidNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(MermaidBlockView)
  },
})
