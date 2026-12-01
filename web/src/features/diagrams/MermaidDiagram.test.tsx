import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MermaidDiagram } from './MermaidDiagram'
import { DiagramError, renderMermaid, type DiagramImage } from './renderMermaid'

vi.mock('./renderMermaid', async (original) => ({
  ...(await original<typeof import('./renderMermaid')>()),
  renderMermaid: vi.fn(),
}))
const image: DiagramImage = {
  url: 'data:image/svg+xml,test',
  alt: 'Mermaid diagram',
  width: 160,
  height: 80,
}
const renderer = vi.mocked(renderMermaid)
async function tick() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200)
  })
}
beforeEach(() => {
  vi.useFakeTimers()
  renderer.mockResolvedValue(image)
})
afterEach(() => {
  delete document.documentElement.dataset.theme
  delete document.documentElement.dataset.accent
})

describe('diagram preview lifecycle', () => {
  it('debounces edits, displays an image rather than inline SVG, and preserves a source disclosure', async () => {
    const view = render(<MermaidDiagram source="flowchart TD\n A --> B" />)
    view.rerender(<MermaidDiagram source="flowchart TD\n A --> C" />)
    expect(renderer).not.toHaveBeenCalled()
    await tick()
    expect(renderer).toHaveBeenCalledOnce()
    expect(renderer.mock.calls[0][0]).toContain('A --> C')
    expect(screen.getByRole('img', { name: 'Mermaid diagram' })).toHaveAttribute('src', image.url)
    expect(document.querySelector('svg')).toBeNull()
    expect(screen.getByText('Mermaid source')).toBeInTheDocument()
  })
  it('ignores late renders after a source change and hides stale images while rendering', async () => {
    let finish!: (value: DiagramImage) => void
    renderer.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const view = render(<MermaidDiagram source="flowchart TD\n A --> B" />)
    await tick()
    const oldSignal = renderer.mock.calls[0][1]
    view.rerender(<MermaidDiagram source="flowchart TD\n A --> C" />)
    expect(oldSignal.aborted).toBe(true)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    await tick()
    await act(async () => {
      finish({ ...image, alt: 'Old image' })
    })
    expect(screen.getByRole('img', { name: 'Mermaid diagram' })).toBeVisible()
    expect(screen.queryByRole('img', { name: 'Old image' })).not.toBeInTheDocument()
  })
  it('rerenders on theme and accent changes without showing old output', async () => {
    render(<MermaidDiagram source="flowchart TD\n A --> B" />)
    await tick()
    await act(async () => {
      document.documentElement.dataset.theme = 'dark'
      await Promise.resolve()
    })
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    await tick()
    await act(async () => {
      document.documentElement.dataset.accent = 'lavender'
      await Promise.resolve()
    })
    await tick()
    expect(renderer).toHaveBeenCalledTimes(3)
  })
  it('shows actionable validation errors, retains source and recovers after editing', async () => {
    renderer.mockRejectedValueOnce(new DiagramError('Diagram is too large.'))
    const view = render(<MermaidDiagram source={'flowchart TD\n A[<img src=x>]'} />)
    await tick()
    expect(screen.getByRole('status')).toHaveTextContent('Diagram is too large.')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(document.querySelector('code')).toHaveTextContent('<img src=x>')
    view.rerender(<MermaidDiagram source="flowchart TD\n A --> B" />)
    await tick()
    expect(screen.getByRole('img')).toBeVisible()
  })
  it('does not expose raw parser errors or duplicate source inside editor previews', async () => {
    renderer.mockRejectedValueOnce(new Error('Raw parser dump <script>'))
    render(<MermaidDiagram source="flowchart TD invalid" showSource={false} />)
    await tick()
    expect(screen.getByRole('status')).toHaveTextContent('Check the Mermaid syntax')
    expect(screen.queryByText(/Raw parser/)).not.toBeInTheDocument()
    expect(document.querySelector('details')).toBeNull()
  })
  it('cancels work on unmount', async () => {
    const view = render(<MermaidDiagram source="flowchart TD\n A --> B" />)
    view.unmount()
    await tick()
    expect(renderer).not.toHaveBeenCalled()
  })
})
