import { afterEach, expect, it } from 'vitest'
import { annotationSegments, selectableBlocks, selectedPassage } from './anchors'
import type { Annotation } from './types'

afterEach(() => {
  window.getSelection()?.removeAllRanges()
  document.body.replaceChildren()
})

it('enumerates only leaf blocks, excluding Mermaid source and empty text', () => {
  const root = document.createElement('div')
  root.innerHTML =
    '<blockquote><p>Hello <strong>😀 world</strong><br>next</p></blockquote><ul><li>Task</li><li><p>Nested</p></li></ul><pre data-type="mermaid"><code>flowchart TD</code></pre><p> </p><pre><code>Plain code</code></pre>'
  expect(selectableBlocks(root).map((el) => el.textContent)).toEqual([
    'Hello 😀 worldnext',
    'Task',
    'Nested',
    'Plain code',
  ])
})

it('extracts a quote across inline formatting with UTF-16 offsets and rejects cross-block selection', () => {
  const root = document.createElement('div')
  root.innerHTML =
    '<p data-annotation-block="0">Hello 😀 <strong>world</strong> &amp; friends.</p><p data-annotation-block="1">Next block</p>'
  document.body.append(root)
  const p = root.firstElementChild!
  const range = document.createRange()
  range.setStart(p.firstChild!, 6)
  range.setEnd(p.querySelector('strong')!.firstChild!, 5)
  window.getSelection()!.addRange(range)
  expect(selectedPassage(root)).toEqual({ quote: '😀 world', block_index: 0, start: 6 })
  range.setEnd(root.lastElementChild!.firstChild!, 4)
  window.getSelection()!.removeAllRanges()
  window.getSelection()!.addRange(range)
  expect(selectedPassage(root)).toBeUndefined()
})

it('partitions overlapping annotation ranges without dropping or duplicating text', () => {
  const notes = [
    { id: 1, start: 1, end: 5 },
    { id: 2, start: 3, end: 7 },
  ] as Annotation[]
  expect(annotationSegments('abcdefgh', 0, notes)).toEqual([
    { text: 'a', ids: [] },
    { text: 'bc', ids: [1] },
    { text: 'de', ids: [1, 2] },
    { text: 'fg', ids: [2] },
    { text: 'h', ids: [] },
  ])
  expect(annotationSegments('def', 3, notes)).toEqual([
    { text: 'de', ids: [1, 2] },
    { text: 'f', ids: [2] },
  ])
})
