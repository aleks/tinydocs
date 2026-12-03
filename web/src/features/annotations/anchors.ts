import type { Annotation, AnnotationSelection } from './types'

export const annotationBlockSelector = 'p,h1,h2,h3,h4,pre,li,td,th,blockquote,div'

export function selectableBlocks(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(annotationBlockSelector)).filter(
    (el) =>
      !el.closest('pre[data-type="mermaid"]') &&
      !el.querySelector(annotationBlockSelector) &&
      !!el.textContent?.trim(),
  )
}

export function selectedPassage(root: HTMLElement): AnnotationSelection | undefined {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return
  const range = selection.getRangeAt(0)
  const parent = (n: Node) => (n instanceof Element ? n : n.parentElement)
  const start = parent(range.startContainer)?.closest<HTMLElement>('[data-annotation-block]')
  const end = parent(range.endContainer)?.closest<HTMLElement>('[data-annotation-block]')
  if (!start || start !== end || !root.contains(start)) return
  const quote = range.toString()
  if (!quote.trim() || new TextEncoder().encode(quote).length > 10_000) return
  const before = document.createRange()
  before.selectNodeContents(start)
  before.setEnd(range.startContainer, range.startOffset)
  return {
    quote,
    block_index: Number(start.dataset.annotationBlock),
    start: before.toString().length,
  }
}

export function annotationSegments(text: string, offset: number, notes: Annotation[]) {
  const boundaries = new Set([0, text.length])
  for (const note of notes) {
    if (note.start > offset && note.start < offset + text.length)
      boundaries.add(note.start - offset)
    if (note.end > offset && note.end < offset + text.length) boundaries.add(note.end - offset)
  }
  const points = [...boundaries].sort((a, b) => a - b)
  return points.slice(0, -1).map((start, i) => ({
    text: text.slice(start, points[i + 1]),
    ids: notes
      .filter((n) => n.start <= offset + start && n.end >= offset + points[i + 1])
      .map((n) => n.id),
  }))
}
