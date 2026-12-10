import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
} from 'react'
import { MessageSquarePlus, MessageSquare } from 'lucide-react'
import type { DocNode } from '../../shared/types'
import { api } from '../../shared/api'
import { DocumentContent } from '../documents/DocumentContent'
import { Modal } from '../../shared/ui/Modal'
import { useSelectionAction } from './useSelectionAction'
import { AnnotationQuote } from './AnnotationQuote'
import { AnnotationSidebar, compactAnnotations } from './AnnotationSidebar'
import type { AnnotatedDocumentData, Annotation, AnnotationSelection } from './types'

type Popup = { selection: AnnotationSelection; rect?: DOMRect } | { ids: number[]; rect?: DOMRect }
const NO_ANNOTATIONS: Annotation[] = []

export function AnnotatedDocument({
  node,
  onDirty,
  onBusy,
  renderActions,
  children,
}: {
  node: DocNode
  onDirty: (dirty: boolean) => void
  onBusy: (busy: boolean) => void
  renderActions?: (annotationsButton: ReactNode) => ReactNode
  children?: ReactNode
}) {
  const [data, setData] = useState<AnnotatedDocumentData>()
  const [error, setError] = useState('')
  const [popup, setPopup] = useState<Popup>()
  const [showNotes, setShowNotes] = useState(false)
  const [jump, setJump] = useState<{ id: number; request: number }>()
  const [jumpNotice, setJumpNotice] = useState('')
  const handledJump = useRef(0)
  const jumpSequence = useRef(0)
  const sidebarToggle = useRef<HTMLButtonElement>(null)
  const sidebarId = useId()
  const [body, setBody] = useState('')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const {
    action: selection,
    button: selectionButton,
    dismiss: dismissSelection,
  } = useSelectionAction(
    root,
    !!data && data.version === node.version && !popup && !saving && !error,
  )
  const sequence = useRef(0)
  const savingRef = useRef(false)
  const popupRef = useRef<Popup | undefined>(undefined)
  popupRef.current = popup
  const notes = data?.version === node.version ? data.annotations : NO_ANNOTATIONS
  const annotationCount = data?.version === node.version ? notes.length : undefined
  const countDescription =
    annotationCount === undefined
      ? error
        ? 'Annotation count unavailable.'
        : 'Loading annotation count.'
      : `${annotationCount} ${annotationCount === 1 ? 'annotation' : 'annotations'} ${error ? 'from the last successful load' : 'available'}, including resolved and detached notes.`
  const active = popup && 'ids' in popup ? notes.filter((n) => popup.ids.includes(n.id)) : []
  const creating = !!popup && 'selection' in popup
  const changed = creating ? !!body : editing && body !== active[0]?.body

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++sequence.current
      try {
        const value = await api.document(node.id, signal)
        if (seq !== sequence.current || signal?.aborted || popupRef.current || savingRef.current)
          return
        if (value.version !== node.version)
          throw new Error('This page changed. Refresh the workspace before adding a comment.')
        setData(value)
        setError('')
      } catch (e) {
        if (seq === sequence.current && !signal?.aborted && !popupRef.current && !savingRef.current)
          setError(e instanceof Error ? e.message : 'Could not load annotations')
      }
    },
    [node.id, node.version],
  )

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    const focus = () => {
      if (!savingRef.current && !popupRef.current) void load(controller.signal)
    }
    window.addEventListener('focus', focus)
    return () => {
      controller.abort()
      window.removeEventListener('focus', focus)
    }
  }, [load])
  useEffect(() => {
    onDirty(changed)
    return () => onDirty(false)
  }, [changed, onDirty])
  useEffect(() => {
    onBusy(saving)
    return () => onBusy(false)
  }, [saving, onBusy])
  useEffect(() => {
    if (!jump || handledJump.current === jump.request) return
    handledJump.current = jump.request
    const note = notes.find((n) => n.id === jump.id)
    const target = root.current?.querySelector<HTMLElement>(`[data-annotation-ids~="${jump.id}"]`)
    if (!note || note.anchor_status === 'detached' || !target) {
      setShowNotes(true)
      setJumpNotice(
        note?.anchor_status === 'detached'
          ? 'This annotation is detached. Its original passage has changed.'
          : 'The passage is unavailable in this view. Refresh the document to check its current text.',
      )
      return
    }
    setJumpNotice('')
    target.scrollIntoView({ block: 'center', behavior: 'auto' })
    target.focus({ preventScroll: true })
  }, [jump, notes])

  function closeSidebar() {
    setShowNotes(false)
    setJump(undefined)
    setJumpNotice('')
    sidebarToggle.current?.focus({ preventScroll: true })
  }
  function jumpTo(note: Annotation) {
    dismissSelection()
    setJump({ id: note.id, request: ++jumpSequence.current })
    if (note.anchor_status === 'attached' && compactAnnotations()) setShowNotes(false)
  }

  const openNotes = useCallback(
    (ids: number[], rect: DOMRect) => {
      dismissSelection()
      setPopup({ ids, rect })
      setBody('')
      setEditing(false)
      setError('')
    },
    [dismissSelection],
  )
  function close() {
    setPopup(undefined)
    setBody('')
    setEditing(false)
    setError('')
  }
  async function mutate(action: () => Promise<Annotation | unknown>, remove?: number) {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError('')
    sequence.current++
    try {
      const result = await action()
      // Apply the accepted write before any refresh; refresh failures are not save failures.
      if (result && typeof result === 'object' && 'id' in result) {
        const note = result as Annotation
        setData((old) =>
          old
            ? {
                ...old,
                annotations: [...old.annotations.filter((n) => n.id !== note.id), note].sort(
                  (a, b) => a.id - b.id,
                ),
              }
            : old,
        )
      } else if (remove)
        setData((old) =>
          old ? { ...old, annotations: old.annotations.filter((n) => n.id !== remove) } : old,
        )
      close()
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : 'Could not save annotation'}. Your note is kept here. Do not retry an uncertain write; close and refresh to reconcile.`,
      )
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  function submitOnShortcut(event: KeyboardEvent<HTMLTextAreaElement | HTMLButtonElement>) {
    if (
      event.key !== 'Enter' ||
      !event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    )
      return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat && !savingRef.current) event.currentTarget.form?.requestSubmit()
  }
  const popupTop = popup?.rect
    ? `clamp(12px, ${popup.rect.bottom + 8}px, max(12px, calc(100dvh - 440px)))`
    : undefined
  const popupStyle = popup?.rect
    ? {
        position: 'fixed' as const,
        left: `clamp(12px, ${popup.rect.left}px, max(12px, calc(100vw - 372px)))`,
        top: popupTop,
        maxHeight: `min(600px, calc(100dvh - ${popupTop} - 12px))`,
      }
    : undefined
  const annotationsButton = (
    <button
      ref={sidebarToggle}
      type="button"
      className="text-button"
      aria-label="Annotations"
      aria-describedby={`${sidebarId}-count-description`}
      aria-expanded={showNotes}
      aria-controls={sidebarId}
      onClick={() => {
        if (showNotes) closeSidebar()
        else {
          dismissSelection()
          setShowNotes(true)
        }
      }}
    >
      <MessageSquare size={14} /> Annotations
      <span className="annotation-count" aria-hidden="true">
        {annotationCount ?? (error ? '—' : '…')}
      </span>
      <span className="annotation-count-description" id={`${sidebarId}-count-description`}>
        {countDescription}
      </span>
    </button>
  )
  return (
    <>
      {renderActions ? (
        renderActions(annotationsButton)
      ) : (
        <div className="document-actions">{annotationsButton}</div>
      )}
      <div className={`annotated-document${showNotes ? ' with-annotations' : ''}`}>
        <article className="reading-sheet">
          <div className="annotation-toolbar">
            <span className="annotation-hint">Select text in one block to comment.</span>
          </div>
          {selection && (
            <button
              ref={selectionButton}
              type="button"
              className="annotation-selection-action"
              style={selection.position}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setPopup({ selection: selection.passage, rect: selection.rect })
                dismissSelection()
                setBody('')
                setEditing(false)
                setError('')
              }}
            >
              <MessageSquarePlus size={14} aria-hidden="true" /> Add comment
            </button>
          )}
          {!data && !error && !showNotes && (
            <p className="annotation-hint" role="status">
              Loading annotations…
            </p>
          )}
          {error && !popup && !showNotes && (
            <p role="alert">
              {error}{' '}
              <button className="text-button" onClick={() => void load()}>
                Refresh annotations
              </button>
            </p>
          )}
          <div ref={root}>
            <DocumentContent
              html={node.content}
              annotations={notes}
              blocks={data?.version === node.version ? data.annotation_blocks : undefined}
              onAnnotation={openNotes}
              selectedAnnotationId={jump?.id}
            />
          </div>
          {children}
        </article>
        {showNotes && (
          <AnnotationSidebar
            id={sidebarId}
            notes={notes}
            loaded={!!data}
            selectedId={jump?.id}
            notice={jumpNotice}
            busy={saving || !!popup}
            suspended={!!popup}
            error={popup ? '' : error}
            close={closeSidebar}
            refresh={() => void load()}
            select={jumpTo}
            open={(note, rect) => openNotes([note.id], rect)}
          />
        )}
      </div>
      {popup && (
        <Modal
          className="modal annotation-popup"
          labelledBy="annotation-title"
          saving={saving}
          changed={changed}
          close={close}
          initialFocus={creating || editing ? 'textarea' : 'button'}
          style={popupStyle}
          backdropClassName="annotation-backdrop"
        >
          {(requestClose) => (
            <>
              <div className="annotation-popup-heading">
                <h2 id="annotation-title">{creating ? 'Add comment' : 'Annotation'}</h2>
                <button
                  type="button"
                  className="text-button"
                  disabled={saving}
                  onClick={requestClose}
                >
                  Close
                </button>
              </div>
              {creating && 'selection' in popup && (
                <AnnotationQuote quote={popup.selection.quote} />
              )}
              {!creating &&
                active.map((note) => (
                  <div key={note.id} className="annotation-detail">
                    <span className="annotation-meta">
                      #{note.id} · {note.status} · {note.anchor_status} · Selected in version{' '}
                      {note.created_version}
                    </span>
                    <AnnotationQuote quote={note.quote} />
                    {!editing && <p className="annotation-body">{note.body}</p>}
                    {!editing && (
                      <div className="annotation-controls">
                        <button
                          className="text-button"
                          disabled={saving}
                          onClick={() => {
                            setPopup({ ids: [note.id], rect: popup.rect })
                            setEditing(true)
                            setBody(note.body)
                          }}
                        >
                          Edit comment
                        </button>
                        <button
                          className="text-button"
                          disabled={saving}
                          onClick={() =>
                            void mutate(() =>
                              api.updateAnnotation(note, {
                                status: note.status === 'open' ? 'resolved' : 'open',
                              }),
                            )
                          }
                        >
                          {note.status === 'open' ? 'Resolve' : 'Reopen'}
                        </button>
                        <button
                          className="text-button danger-text"
                          disabled={saving}
                          onClick={() => {
                            if (confirm('Permanently delete this annotation?'))
                              void mutate(() => api.deleteAnnotation(note), note.id)
                          }}
                        >
                          Delete comment
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              {(creating || editing) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (
                      savingRef.current ||
                      !body.trim() ||
                      new TextEncoder().encode(body).length > 10_000
                    )
                      return
                    if ('selection' in popup)
                      void mutate(() => api.createAnnotation(node, popup.selection, body))
                    else if (active[0]) void mutate(() => api.updateAnnotation(active[0], { body }))
                  }}
                >
                  <label htmlFor="annotation-body">Comment</label>
                  <textarea
                    id="annotation-body"
                    value={body}
                    disabled={saving}
                    onChange={(e) => setBody(e.target.value)}
                    onKeyDown={submitOnShortcut}
                    rows={5}
                    required
                  />
                  <p className="annotation-hint">
                    Plain text · up to 10,000 UTF-8 bytes. Notes are visible to readers and agents.{' '}
                    ⌘+Enter to save.
                  </p>
                  <button
                    className="button primary"
                    disabled={
                      saving || !body.trim() || new TextEncoder().encode(body).length > 10_000
                    }
                    type="submit"
                    aria-keyshortcuts="Meta+Enter"
                    onKeyDown={submitOnShortcut}
                  >
                    {saving ? 'Saving…' : 'Save comment'}
                  </button>
                </form>
              )}
              {error && <p role="alert">{error}</p>}
            </>
          )}
        </Modal>
      )}
    </>
  )
}
