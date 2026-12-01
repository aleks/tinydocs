import DOMPurify from 'dompurify'

export const MAX_MERMAID_LENGTH = 20_000
export const MAX_MERMAID_LINES = 250
export const MAX_MERMAID_EDGES = 200

export interface DiagramImage {
  url: string
  alt: string
  width: number
  height: number
}

export class DiagramError extends Error {}

// Rendering is deliberately restricted to noninteractive, self-contained diagrams.
// Guard before loading Mermaid: source may come from an untrusted API/MCP client.
export function validateMermaid(source: string) {
  if (!source.trim()) throw new DiagramError('Add Mermaid source to preview a diagram.')
  if (
    source.length > MAX_MERMAID_LENGTH ||
    source.split(/\r\n?|\n/).length > MAX_MERMAID_LINES ||
    source.split(';').length > MAX_MERMAID_LINES
  ) {
    throw new DiagramError(
      'Diagram is too large. Use at most 20,000 characters, 250 lines and 200 edges.',
    )
  }
  if (/^\s*---/.test(source) || /%%\s*\{/.test(source)) {
    throw new DiagramError('Mermaid configuration directives and frontmatter are not supported.')
  }
  if (
    /\$\$|\bfa[brs]?:fa-/i.test(source) ||
    /\b(?:https?|ftp|file)\s*:\s*\/\/|\b(?:javascript|vbscript)\s*:|\bdata:\S|url\s*\(|@\s*\{|::\s*icon\s*\(/i.test(
      source,
    ) ||
    /<\s*\/?\s*(?:script|img|image|iframe|object|embed|svg|style|link|foreignObject|video|audio|source|a)\b/i.test(
      source,
    ) ||
    /(?:^|[\r\n;])\s*(?:click|callback|style|classDef|linkStyle|cssClass|link|links)(?:\s|$)/i.test(
      source,
    )
  ) {
    throw new DiagramError(
      'Use plain diagram labels. Links, images, icons, HTML, math and custom styles are not supported.',
    )
  }
  const firstLine = source.replace(/^\s*%%[^\n]*(?:\n|$)/gm, '').trimStart()
  if (
    !/^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|pie|journey|gitGraph|mindmap|timeline)\b/.test(
      firstLine,
    )
  ) {
    throw new DiagramError(
      'Start with a supported Mermaid diagram type, such as flowchart, sequenceDiagram or classDiagram.',
    )
  }
}

export function diagramImage(svg: string): DiagramImage {
  if (svg.length > 2_000_000)
    throw new DiagramError('The generated diagram is too large to display.')
  const clean = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: [
      'foreignObject',
      'a',
      'image',
      'use',
      'script',
      'animate',
      'animateMotion',
      'animateTransform',
      'set',
    ],
    FORBID_ATTR: ['href', 'xlink:href'],
  })
  const doc = new DOMParser().parseFromString(clean, 'image/svg+xml')
  const root = doc.documentElement
  if (
    root.localName !== 'svg' ||
    root.namespaceURI !== 'http://www.w3.org/2000/svg' ||
    doc.querySelector('parsererror')
  )
    throw new DiagramError('Could not generate a valid diagram image.')
  for (const element of doc.querySelectorAll('style,[style]')) {
    const css =
      element.localName === 'style'
        ? element.textContent || ''
        : element.getAttribute('style') || ''
    const plainCSS = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const externalURL = Array.from(plainCSS.matchAll(/url\(\s*([^)]*)\)/gi)).some(
      (match) =>
        !match[1]
          .trim()
          .replace(/^['"]|['"]$/g, '')
          .startsWith('#'),
    )
    if (
      externalURL ||
      /@import|@font-face|expression\s*\(|\b(?:https?|file|data|javascript)\s*:/i.test(plainCSS)
    ) {
      throw new DiagramError('The generated diagram contains unsupported styling.')
    }
  }
  const viewBox = (root.getAttribute('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const width = viewBox[2],
    height = viewBox[3]
  if (
    viewBox.length !== 4 ||
    !viewBox.every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    width > 12_000 ||
    height > 12_000
  ) {
    throw new DiagramError('The generated diagram dimensions are too large or invalid.')
  }
  root.setAttribute('width', String(Math.ceil(width)))
  root.setAttribute('height', String(Math.ceil(height)))
  const serialized = new XMLSerializer().serializeToString(root)
  // SVG-as-image is a second boundary: no active inline SVG, callbacks or external
  // document content is mounted into the application DOM. Never call bindFunctions.
  return {
    url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`,
    alt: root.querySelector('title')?.textContent?.trim() || 'Mermaid diagram',
    width: Math.ceil(width),
    height: Math.ceil(height),
  }
}

let sequence = 0
let queue: Promise<void> = Promise.resolve()

export function renderMermaid(source: string, signal: AbortSignal): Promise<DiagramImage> {
  const task = queue.then(async () => {
    signal.throwIfAborted()
    validateMermaid(source)
    // Keep Mermaid and its diagram grammars off the ordinary reading/editor path.
    const { default: mermaid } = await import('mermaid')
    signal.throwIfAborted()
    const styles = getComputedStyle(document.documentElement)
    const color = (name: string) => styles.getPropertyValue(name).trim()
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      maxTextSize: MAX_MERMAID_LENGTH,
      maxEdges: MAX_MERMAID_EDGES,
      htmlLabels: false,
      secure: [
        'secure',
        'securityLevel',
        'startOnLoad',
        'suppressErrorRendering',
        'maxTextSize',
        'maxEdges',
        'htmlLabels',
        'theme',
        'themeCSS',
        'themeVariables',
        'fontFamily',
        'altFontFamily',
        'dompurifyConfig',
        'flowchart',
        'sequence',
        'class',
        'state',
        'er',
        'gantt',
        'pie',
        'journey',
        'gitGraph',
        'mindmap',
        'timeline',
        'layout',
        'look',
      ],
      theme: 'base',
      fontFamily: '-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif',
      flowchart: { htmlLabels: false },
      themeVariables: {
        darkMode: document.documentElement.dataset.theme === 'dark',
        background: color('--surface'),
        primaryColor: color('--accent-soft'),
        primaryTextColor: color('--text'),
        primaryBorderColor: color('--accent-text'),
        secondaryColor: color('--column'),
        tertiaryColor: color('--bg'),
        lineColor: color('--secondary'),
        textColor: color('--text'),
      },
    })
    const container = document.createElement('div')
    container.className = 'mermaid-render-container'
    container.setAttribute('aria-hidden', 'true')
    document.body.append(container)
    try {
      const { svg } = await mermaid.render(`tinydocs-diagram-${++sequence}`, source, container)
      signal.throwIfAborted()
      return diagramImage(svg)
    } finally {
      container.remove()
    }
  })
  // Mermaid has global configuration; serialize complete configure/render pairs.
  // Rejected or cancelled work must not poison subsequent diagram renders.
  queue = task.then(
    () => undefined,
    () => undefined,
  )
  return task
}
