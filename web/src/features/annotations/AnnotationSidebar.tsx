import { useEffect, useRef, useState } from 'react'
import { X, RefreshCw } from 'lucide-react'
import { Modal } from '../../shared/ui/Modal'
import { quotePreview } from './AnnotationQuote'
import type { Annotation } from './types'

export const COMPACT_ANNOTATIONS = '(max-width: 1100px)'
export function compactAnnotations() {
  return window.matchMedia?.(COMPACT_ANNOTATIONS).matches ?? false
}

export function AnnotationSidebar({
  id,
  notes,
  loaded,
  selectedId,
  notice,
  busy,
  suspended,
  error,
  close,
  refresh,
  select,
  open,
}: {
  id: string
  notes: Annotation[]
  loaded: boolean
  selectedId?: number
  notice: string
  busy: boolean
  suspended: boolean
  error: string
  close: () => void
  refresh: () => void
  select: (note: Annotation) => void
  open: (note: Annotation, rect: DOMRect) => void
}) {
  const [compact, setCompact] = useState(compactAnnotations)
  const closeButton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const suspendedRef = useRef(suspended)
  suspendedRef.current = suspended
  useEffect(() => {
    const query = window.matchMedia?.(COMPACT_ANNOTATIONS)
    if (!query) return
    const change = () => setCompact(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    if (!compact && !suspendedRef.current) closeButton.current?.focus({ preventScroll: true })
  }, [compact])
  useEffect(() => {
    if (compact) return
    const key = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        event.target instanceof Node &&
        panel.current?.contains(event.target)
      ) {
        event.preventDefault()
        close()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [compact, close])

  const content = (
    <>
      <div className="annotation-list-heading">
        <h2 id={`${id}-title`}>
          Annotations <span className="count">{loaded ? notes.length : '…'}</span>
        </h2>
        <button
          ref={closeButton}
          type="button"
          className="icon-button"
          aria-label="Close annotations"
          onClick={close}
        >
          <X size={16} />
        </button>
      </div>
      <div className="annotation-sidebar-tools">
        <span className="annotation-hint">All notes · open, resolved and detached</span>
        <button
          type="button"
          className="icon-button"
          disabled={busy}
          onClick={refresh}
          aria-label="Refresh annotations"
        >
          <RefreshCw size={14} />
        </button>
      </div>
      {error && (
        <p className="annotation-jump-notice" role="alert">
          {error}
        </p>
      )}
      {!loaded && !error && (
        <p className="annotation-hint" role="status">
          Loading annotations…
        </p>
      )}
      {notice && !notes.some((note) => note.id === selectedId) && (
        <p className="annotation-jump-notice" role="status">
          {notice}
        </p>
      )}
      {loaded && !notes.length && (
        <p className="annotation-hint">No annotations yet. Select a passage to add a comment.</p>
      )}
      <ol className="annotation-sidebar-list">
        {notes.map((note) => (
          <li
            key={note.id}
            className={
              selectedId === note.id
                ? 'annotation-sidebar-item selected'
                : 'annotation-sidebar-item'
            }
          >
            <button
              type="button"
              className="annotation-card"
              aria-label={`Go to annotation ${note.id}`}
              aria-pressed={selectedId === note.id}
              aria-describedby={`${id}-${note.id}-quote ${id}-${note.id}-body`}
              onClick={() => select(note)}
            >
              <span className="annotation-meta">
                {note.status === 'resolved' ? 'Resolved' : 'Open'} ·{' '}
                {note.anchor_status === 'detached' ? 'Detached — passage changed' : 'Attached'} · #
                {note.id}
              </span>
              <q id={`${id}-${note.id}-quote`}>{quotePreview(note.quote) || note.quote}</q>
              <span id={`${id}-${note.id}-body`} className="annotation-body">
                {note.body}
              </span>
            </button>
            {selectedId === note.id && notice && (
              <p className="annotation-jump-notice" role="status">
                {notice}
              </p>
            )}
            <button
              type="button"
              className="text-button annotation-open-comment"
              aria-describedby={`${id}-${note.id}-quote`}
              onClick={(event) => open(note, event.currentTarget.getBoundingClientRect())}
            >
              Open comment
            </button>
          </li>
        ))}
      </ol>
    </>
  )
  if (compact && suspended) return null
  if (compact)
    return (
      <Modal
        className="annotation-sidebar annotation-drawer"
        labelledBy={`${id}-title`}
        saving={false}
        changed={false}
        close={close}
        initialFocus="button"
      >
        {() => (
          <section id={id} aria-label="Document annotations">
            {content}
          </section>
        )}
      </Modal>
    )
  return (
    <aside id={id} className="annotation-sidebar" aria-label="Document annotations" ref={panel}>
      {content}
    </aside>
  )
}
