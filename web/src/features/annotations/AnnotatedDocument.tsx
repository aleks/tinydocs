import { useCallback, useEffect, useRef, useState } from 'react'
import { MessageSquarePlus } from 'lucide-react'
import type { DocNode } from '../../shared/types'
import { api } from '../../shared/api'
import { DocumentContent } from '../documents/DocumentContent'
import { Modal } from '../../shared/ui/Modal'
import { useSelectionAction } from './useSelectionAction'
import { AnnotationQuote } from './AnnotationQuote'
import type { AnnotatedDocumentData, Annotation, AnnotationSelection } from './types'

type Popup = { selection: AnnotationSelection; rect?: DOMRect } | { ids: number[]; rect?: DOMRect }

export function AnnotatedDocument({
  node,
  onDirty,
  onBusy,
}: {
  node: DocNode
  onDirty: (dirty: boolean) => void
  onBusy: (busy: boolean) => void
}) {
  const [data, setData] = useState<AnnotatedDocumentData>()
  const [error, setError] = useState('')
  const [popup, setPopup] = useState<Popup>()
  const [showNotes, setShowNotes] = useState(false)
  const [showResolved, setShowResolved] = useState(false)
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
  const notes = data?.version === node.version ? data.annotations : []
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
      setShowNotes(true)
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : 'Could not save annotation'}. Your note is kept here. Do not retry an uncertain write; close and refresh to reconcile.`,
      )
    } finally {
      savingRef.current = false
      setSaving(false)
    }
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
  return (
    <div className="annotated-document">
      <div className="annotation-toolbar">
        <span className="annotation-hint">Select text in one block to comment.</span>
        <button
          className="text-button"
          aria-expanded={showNotes}
          onClick={() => setShowNotes((v) => !v)}
        >
          Annotations ({data ? notes.filter((n) => n.status === 'open').length : '…'})
        </button>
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
      {!data && !error && (
        <p className="annotation-hint" role="status">
          Loading annotations…
        </p>
      )}
      {error && !popup && (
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
        />
      </div>
      {showNotes && (
        <section className="annotation-list" aria-label="Document annotations">
          <div className="annotation-list-heading">
            <h2>Annotations</h2>
            <label>
              <input
                type="checkbox"
                checked={showResolved}
                onChange={(e) => setShowResolved(e.target.checked)}
              />{' '}
              Show resolved
            </label>
            <button
              className="text-button"
              disabled={saving || !!popup}
              onClick={() => void load()}
            >
              Refresh annotations
            </button>
          </div>
          {notes
            .filter((n) => showResolved || n.status === 'open')
            .map((note) => (
              <button
                key={note.id}
                className="annotation-card"
                onClick={(e) => openNotes([note.id], e.currentTarget.getBoundingClientRect())}
              >
                <span className="annotation-meta">
                  {note.status === 'resolved' ? 'Resolved' : 'Open'} ·{' '}
                  {note.anchor_status === 'detached' ? 'Detached — passage changed' : 'Attached'} ·
                  #{note.id}
                </span>
                <q>{note.quote}</q>
                <span className="annotation-body">{note.body}</span>
              </button>
            ))}
          {!notes.some((n) => showResolved || n.status === 'open') && (
            <p className="muted">No {showResolved ? '' : 'open '}annotations.</p>
          )}
        </section>
      )}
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
                    if (!body.trim() || new TextEncoder().encode(body).length > 10_000) return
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
                    rows={5}
                    required
                  />
                  <p className="annotation-hint">
                    Plain text · up to 10,000 UTF-8 bytes. Notes are visible to readers and agents.
                  </p>
                  <button
                    className="button primary"
                    disabled={
                      saving || !body.trim() || new TextEncoder().encode(body).length > 10_000
                    }
                    type="submit"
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
    </div>
  )
}
