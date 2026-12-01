import { useEffect, useState } from 'react'
import { DiagramError, renderMermaid, type DiagramImage } from './renderMermaid'

function appearanceKey() {
  return `${document.documentElement.dataset.theme}:${document.documentElement.dataset.accent}`
}

export function MermaidDiagram({
  source,
  showSource = true,
}: {
  source: string
  showSource?: boolean
}) {
  const [appearance, setAppearance] = useState(appearanceKey)
  const [result, setResult] = useState<{
    source: string
    appearance: string
    image?: DiagramImage
    error?: string
  }>()
  useEffect(() => {
    const observer = new MutationObserver(() => setAppearance(appearanceKey()))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-accent'],
    })
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    // Debounce source edits, cancel superseded queued work, and discard stale output.
    const timeout = window.setTimeout(() => {
      renderMermaid(source, controller.signal)
        .then((image) => {
          if (!controller.signal.aborted) setResult({ source, appearance, image })
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setResult({
              source,
              appearance,
              error:
                error instanceof DiagramError
                  ? error.message
                  : 'Unable to render this diagram. Check the Mermaid syntax.',
            })
        })
    }, 200)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [source, appearance])
  const current = result?.source === source && result.appearance === appearance ? result : undefined
  return (
    <figure className="mermaid-diagram">
      {!current && (
        <p className="mermaid-status" role="status">
          Rendering diagram…
        </p>
      )}
      {current?.error && (
        <p className="mermaid-error" role="status">
          {current.error}
        </p>
      )}
      {current?.image && (
        <div className="mermaid-output">
          <img
            className="mermaid-image"
            src={current.image.url}
            width={current.image.width}
            height={current.image.height}
            alt={current.image.alt}
            draggable={false}
          />
        </div>
      )}
      {showSource && (
        <details className="mermaid-source">
          <summary>Mermaid source</summary>
          <pre>
            <code>{source}</code>
          </pre>
        </details>
      )}
    </figure>
  )
}
