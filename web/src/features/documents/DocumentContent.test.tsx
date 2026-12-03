import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { DocumentContent } from './DocumentContent'
import { hasDocumentContent } from '../../shared/content'

vi.mock('../diagrams/MermaidDiagram', () => ({
  MermaidDiagram: ({ source }: { source: string }) => <div data-testid="diagram">{source}</div>,
}))

it('renders sanitized rich text and nested Mermaid blocks while keeping plain code unchanged', () => {
  render(
    <DocumentContent
      html={
        '<h2>Guide</h2><blockquote><pre data-type="mermaid"><code>flowchart TD\n A --&gt; B</code></pre></blockquote><pre><code>Plain code</code></pre><table><tr><td colspan="2"><strong>Cell</strong></td></tr></table><input type="checkbox" checked><script>alert(1)</script><p onclick="alert(1)">Safe</p>'
      }
    />,
  )
  expect(screen.getByTestId('diagram')).toHaveTextContent('A --> B')
  expect(screen.getByText('Plain code').closest('pre')).toBeInTheDocument()
  expect(screen.getByText('Cell').closest('td')).toHaveAttribute('colspan', '2')
  expect(screen.getByRole('checkbox')).toBeChecked()
  expect(screen.getByRole('checkbox')).toBeDisabled()
  expect(document.querySelector('script,[onclick]')).toBeNull()
})

it('disables all selectable blocks when any canonical block differs', () => {
  render(
    <DocumentContent
      html="<p>Same</p><p>Different</p>"
      blocks={[
        { index: 0, text: 'Same' },
        { index: 1, text: 'Mismatch' },
      ]}
    />,
  )
  expect(document.querySelector('[data-annotation-block]')).toBeNull()
})

it('keeps empty diagram blocks visible without turning empty paragraphs into content', () => {
  expect(hasDocumentContent('<p><br></p>')).toBe(false)
  expect(hasDocumentContent('<pre data-type="mermaid"><code></code></pre>')).toBe(true)
  expect(hasDocumentContent('<hr>')).toBe(true)
})
