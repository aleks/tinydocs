import { describe, expect, it } from 'vitest'
import { safeHTML } from './content'

describe('document sanitization', () => {
  it('makes reading-mode task inputs non-editable checkboxes', () => {
    const doc = new DOMParser().parseFromString(
      safeHTML('<input type="text" value="Not a form">'),
      'text/html',
    )
    expect(doc.querySelector('input')?.type).toBe('checkbox')
    expect(doc.querySelector('input')?.disabled).toBe(true)
  })
  it('removes scripts, handlers, unsafe links and embeds', () => {
    const html = safeHTML(
      '<script>alert(1)</script><p onclick="alert(1)">Safe</p><a href="javascript:alert(1)">Link</a><iframe src="https://evil.test"></iframe><img src=x onerror=alert(1)>',
    )
    expect(html).not.toMatch(/script|onclick|iframe|onerror|javascript:/)
    expect(html).toContain('<p>Safe</p>')
  })
  it('retains rich text structure and task-list metadata', () => {
    const html =
      '<h2>Guide</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Task</p></li></ul><table><tbody><tr><td colspan="2"><p>Cell</p></td></tr></tbody></table>'
    expect(safeHTML(html)).toContain('data-checked="true"')
    expect(safeHTML(html)).toContain('colspan="2"')
  })
  it('preserves canonical Mermaid source as inert code text and strips preview markup', () => {
    const html = safeHTML(
      '<pre data-type="mermaid" onclick="alert(1)"><code>flowchart TD\n A[&quot;A &amp; B&quot;] --&gt; B</code><svg><script>alert(1)</script></svg></pre>',
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('pre')?.dataset.type).toBe('mermaid')
    expect(doc.querySelector('pre')?.children).toHaveLength(1)
    expect(doc.querySelector('code')?.textContent).toBe('flowchart TD\n A["A & B"] --> B')
    expect(html).not.toMatch(/<svg|<script|onclick/)
  })
})
