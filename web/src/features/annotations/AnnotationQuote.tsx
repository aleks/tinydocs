import { useId, useState } from 'react'

export function quotePreview(quote: string): string | undefined {
  const words = quote.trim().split(/\s+/)
  if (words.length <= 12 && Array.from(quote).length <= 120) return
  return Array.from(words.slice(0, 12).join(' ')).slice(0, 120).join('') + '…'
}

export function AnnotationQuote({ quote }: { quote: string }) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const preview = quotePreview(quote)
  return (
    <div className="annotation-quote-summary">
      <q
        id={id}
        className="annotation-quote"
        tabIndex={expanded ? 0 : undefined}
        role="region"
        aria-label="Selected text"
      >
        {expanded || !preview ? quote : preview}
      </q>
      {preview && (
        <button
          type="button"
          className="text-button annotation-quote-toggle"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Less' : 'More'}
        </button>
      )}
    </div>
  )
}
