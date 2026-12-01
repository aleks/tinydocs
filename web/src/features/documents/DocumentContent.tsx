import { createElement, useMemo, type ReactNode } from 'react'
import { safeHTML } from '../../shared/content'
import { MermaidDiagram } from '../diagrams/MermaidDiagram'

function renderContent(html: string): ReactNode[] {
  const doc = new DOMParser().parseFromString(safeHTML(html), 'text/html')
  function render(node: ChildNode, key: string): ReactNode {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent
    if (!(node instanceof HTMLElement)) return null
    const tag = node.tagName.toLowerCase()
    if (tag === 'pre' && node.dataset.type === 'mermaid')
      return <MermaidDiagram key={key} source={node.textContent || ''} />
    const props: Record<string, string | boolean> = { key }
    for (const attribute of node.attributes) {
      const name = attribute.name
      if (name === 'checked') props.defaultChecked = true
      else if (name === 'disabled') props.disabled = true
      else
        props[name === 'colspan' ? 'colSpan' : name === 'rowspan' ? 'rowSpan' : name] =
          attribute.value
    }
    if (['br', 'hr', 'input'].includes(tag)) return createElement(tag, props)
    return createElement(
      tag,
      props,
      ...Array.from(node.childNodes, (child, index) => render(child, `${key}-${index}`)),
    )
  }
  return Array.from(doc.body.childNodes, (child, index) => render(child, String(index)))
}

export function DocumentContent({ html }: { html: string }) {
  const content = useMemo(() => renderContent(html), [html])
  return <div className="document-body">{content}</div>
}
