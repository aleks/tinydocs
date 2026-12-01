import { beforeEach, describe, expect, it, vi } from 'vitest'
import { diagramImage, renderMermaid, validateMermaid } from './renderMermaid'

const mocked = vi.hoisted(() => ({ initialize: vi.fn(), render: vi.fn() }))
vi.mock('mermaid', () => ({ default: mocked }))
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 80"><title>Request flow</title><rect width="160" height="80"/><text x="10" y="20">Hello</text></svg>'
const source = 'flowchart TD\n  A[Start] --> B[Done]'

beforeEach(() => {
  mocked.initialize.mockReset()
  mocked.render.mockReset().mockResolvedValue({ svg })
})

describe('Mermaid input limits and security', () => {
  it.each([
    'flowchart TD\n A --> B',
    'sequenceDiagram\n Alice->>Bob: Hello',
    'classDiagram\n class Page',
    'stateDiagram-v2\n [*] --> Ready',
    'erDiagram\n USER ||--o{ PAGE : writes',
    'gantt\n title A plan',
    'pie\n "Done" : 1',
    'journey\n title A trip',
    'gitGraph\n commit',
    'mindmap\n root((Notes))',
    'timeline\n title Changes',
    '%% A comment\nflowchart TD\n A[Metadata: notes] --> B',
    'flowchart TD\n A[Data: users] --> B[File: report]',
  ])('allows supported self-contained source: %s', (value) => {
    expect(() => validateMermaid(value)).not.toThrow()
  })
  it.each([
    '',
    'x'.repeat(20_001),
    'flowchart TD\n' + '\n'.repeat(250),
    'flowchart TD\n' + ';'.repeat(250),
    '---\nconfig:\n securityLevel: loose\n---\nflowchart TD\n A --> B',
    '%%{init: {"securityLevel":"loose"}}%%\nflowchart TD\n A --> B',
    'flowchart TD\n A --> B\n click A callback',
    'flowchart TD; A --> B; click A "#target"',
    'flowchart TD\n A[https://example.test] --> B',
    'flowchart TD\n A@{ img: "//example.test/image.png" }',
    'flowchart TD\n A[<img src=x onerror=alert(1)>] --> B',
    'flowchart TD\n classDef red fill:url(//example.test)',
    'mindmap\n root((Notes))\n ::icon(fa fa-book)',
    'flowchart TD\n A["$$x^2$$"] --> B',
    'flowchart TD\n A[fa:fa-book Notes] --> B',
    'classDiagram\n class Page\n callback Page "runCode"',
    'architecture-beta\n service a[API]',
  ])('rejects unsafe, unsupported or oversized source before rendering', async (value) => {
    await expect(renderMermaid(value, new AbortController().signal)).rejects.toThrow()
    expect(mocked.render).not.toHaveBeenCalled()
    expect(document.querySelector('.mermaid-render-container')).toBeNull()
  })
})

describe('sanitized SVG image boundary', () => {
  it('creates a sized SVG-as-image URL and removes active content, links and external image elements', () => {
    const image = diagramImage(
      svg.replace(
        '</svg>',
        '<script>alert(1)</script><foreignObject><p>HTML</p></foreignObject><a href="javascript:alert(1)"><text>Link</text></a><image href="https://evil.test/image.png"/><use href="https://evil.test/sprite.svg#x"/><animate attributeName="href"/><rect onclick="alert(1)"/></svg>',
      ),
    )
    const output = decodeURIComponent(image.url.slice(image.url.indexOf(',') + 1))
    expect(image).toMatchObject({ alt: 'Request flow', width: 160, height: 80 })
    expect(image.url).toMatch(/^data:image\/svg\+xml;charset=utf-8,/)
    expect(output).not.toMatch(/<script|foreignObject|<a\b|<image|<use|<animate|onclick|href=/)
  })
  it('allows only local fragment URL references in generated CSS', () => {
    expect(() =>
      diagramImage(svg.replace('</svg>', '<style>.line{marker-end:url("#arrow")}</style></svg>')),
    ).not.toThrow()
    for (const style of [
      '.x{fill:url(https://evil.test/x)}',
      '@import "https://evil.test/style";',
      '.x{fill:url(//evil.test/x)}',
    ]) {
      expect(() => diagramImage(svg.replace('</svg>', `<style>${style}</style></svg>`))).toThrow(
        /styling/,
      )
    }
  })
  it('rejects invalid SVG, excessive output and excessive dimensions', () => {
    expect(() => diagramImage('<p>Not SVG</p>')).toThrow()
    expect(() => diagramImage('x'.repeat(2_000_001))).toThrow(/too large/)
    expect(() => diagramImage(svg.replace('160 80', '12001 80'))).toThrow(/dimensions/)
  })
})

describe('serialized rendering and cancellation', () => {
  it('locks down configuration and removes its temporary DOM on success and failure', async () => {
    const result = await renderMermaid(source, new AbortController().signal)
    expect(result.width).toBe(160)
    expect(mocked.initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        securityLevel: 'strict',
        startOnLoad: false,
        htmlLabels: false,
        maxTextSize: 20_000,
        maxEdges: 200,
        suppressErrorRendering: true,
        secure: expect.arrayContaining(['securityLevel', 'themeCSS', 'themeVariables']),
      }),
    )
    expect(document.querySelector('.mermaid-render-container')).toBeNull()
    mocked.render.mockRejectedValueOnce(new Error('Syntax problem'))
    await expect(renderMermaid(source, new AbortController().signal)).rejects.toThrow(
      'Syntax problem',
    )
    expect(document.querySelector('.mermaid-render-container')).toBeNull()
    await expect(renderMermaid(source, new AbortController().signal)).resolves.toMatchObject({
      width: 160,
    })
  })
  it('serializes configure/render pairs and skips cancelled queued diagrams', async () => {
    let finish!: (value: { svg: string }) => void
    mocked.render.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const first = renderMermaid(source, new AbortController().signal)
    await vi.waitFor(() => expect(mocked.render).toHaveBeenCalledOnce())
    const controller = new AbortController()
    const second = renderMermaid(source, controller.signal)
    const rejected = second.catch((error) => error)
    controller.abort()
    expect(mocked.initialize).toHaveBeenCalledOnce()
    finish({ svg })
    await first
    await expect(rejected).resolves.toMatchObject({ name: 'AbortError' })
    expect(mocked.render).toHaveBeenCalledOnce()
  })
})
