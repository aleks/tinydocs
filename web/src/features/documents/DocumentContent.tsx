import { createElement, useMemo, type ReactNode } from 'react'
import { safeHTML } from '../../shared/content'
import { MermaidDiagram } from '../diagrams/MermaidDiagram'
import type { Annotation, AnnotationBlock } from '../annotations/types'
import { annotationSegments, selectableBlocks } from '../annotations/anchors'

interface AnnotationRendering {
  annotations?: Annotation[]
  blocks?: AnnotationBlock[]
  onAnnotation?: (ids: number[], rect: DOMRect) => void
  selectedAnnotationId?: number
}

function renderContent(
  html: string,
  { annotations = [], blocks, onAnnotation, selectedAnnotationId }: AnnotationRendering,
): ReactNode[] {
  const doc = new DOMParser().parseFromString(safeHTML(html), 'text/html')
  const leaves = blocks ? selectableBlocks(doc.body) : []
  const indexes = new Map<HTMLElement, number>()
  // Validate the entire sequence, not individual blocks: a removed block could
  // otherwise shift indexes onto a later passage with coincidentally identical text.
  if (
    blocks &&
    leaves.length === blocks.length &&
    leaves.every(
      (element, index) =>
        blocks[index].index === index && blocks[index].text === element.textContent,
    )
  ) {
    leaves.forEach((element, index) => indexes.set(element, index))
  }
  function render(
    node: ChildNode,
    key: string,
    active?: { notes: Annotation[]; offset: number },
  ): ReactNode {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || ''
      if (!active) return text
      const offset = active.offset
      active.offset += text.length
      return annotationSegments(text, offset, active.notes).map((part, i) =>
        part.ids.length ? (
          <span
            key={`${key}-${i}`}
            className={`annotation-highlight${part.ids.includes(selectedAnnotationId ?? -1) ? ' annotation-highlight-current' : ''}`}
            data-annotation-ids={part.ids.join(' ')}
            role="button"
            tabIndex={0}
            aria-label={`Read ${part.ids.length === 1 ? 'comment' : `${part.ids.length} comments`}: ${part.text}`}
            onClick={(event) => {
              if (!window.getSelection()?.isCollapsed) return
              event.preventDefault()
              event.stopPropagation()
              onAnnotation?.(part.ids, event.currentTarget.getBoundingClientRect())
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                event.stopPropagation()
                onAnnotation?.(part.ids, event.currentTarget.getBoundingClientRect())
              }
            }}
          >
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )
    }
    if (!(node instanceof HTMLElement)) return null
    const tag = node.tagName.toLowerCase()
    if (tag === 'pre' && node.dataset.type === 'mermaid')
      return <MermaidDiagram key={key} source={node.textContent || ''} />
    const props: Record<string, string | boolean> = { key }
    const blockIndex = indexes.get(node)
    if (blockIndex !== undefined) {
      props['data-annotation-block'] = String(blockIndex)
      active = {
        offset: 0,
        notes: annotations.filter(
          (n) =>
            (n.status === 'open' || n.id === selectedAnnotationId) &&
            n.anchor_status === 'attached' &&
            n.block_index === blockIndex &&
            node.textContent?.slice(n.start, n.end) === n.quote,
        ),
      }
    }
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
      ...Array.from(node.childNodes, (child, index) => render(child, `${key}-${index}`, active)),
    )
  }
  return Array.from(doc.body.childNodes, (child, index) => render(child, String(index)))
}

export function DocumentContent({
  html,
  annotations,
  blocks,
  onAnnotation,
  selectedAnnotationId,
}: { html: string } & AnnotationRendering) {
  const content = useMemo(
    () => renderContent(html, { annotations, blocks, onAnnotation, selectedAnnotationId }),
    [html, annotations, blocks, onAnnotation, selectedAnnotationId],
  )
  return <div className="document-body">{content}</div>
}
