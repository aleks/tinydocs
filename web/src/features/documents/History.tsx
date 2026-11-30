import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../../shared/api'
import { safeHTML } from '../../shared/content'
import type { DocNode, Revision } from '../../shared/types'
import { Modal } from '../../shared/ui/Modal'

export function History({
  node,
  close,
  restore,
}: {
  node: DocNode
  close: () => void
  restore: (revision: Revision) => void
}) {
  const [revisions, setRevisions] = useState<Revision[]>([]),
    [selected, setSelected] = useState<Revision>()
  const [error, setError] = useState(''),
    [loading, setLoading] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    api
      .revisions(node.id, controller.signal)
      .then((items) => {
        setRevisions(items)
        setSelected(items[0])
        setLoading(false)
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message)
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [node.id])
  return (
    <Modal
      className="modal history-modal"
      labelledBy="history-title"
      saving={false}
      changed={false}
      close={close}
      initialFocus="button"
    >
      {(requestClose) => (
        <>
          <div className="modal-heading">
            <h2 id="history-title">Page history</h2>
            <button className="icon-button" aria-label="Close history" onClick={requestClose}>
              <X size={18} />
            </button>
          </div>
          {loading && (
            <p className="dialog-copy" role="status">
              Loading versions…
            </p>
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="history-layout">
            <div className="revision-list">
              {revisions.map((r) => (
                <button
                  key={r.id}
                  className={selected?.id === r.id ? 'selected' : ''}
                  onClick={() => setSelected(r)}
                >
                  Version {r.version}
                  {r.version === node.version && ' · Current'}
                  <small>{new Date(r.created_at).toLocaleString()}</small>
                </button>
              ))}
            </div>
            <div className="revision-preview">
              {selected && (
                <>
                  <h3>{selected.title}</h3>
                  <div
                    className="document-body"
                    dangerouslySetInnerHTML={{ __html: safeHTML(selected.content) }}
                  />
                </>
              )}
            </div>
          </div>
          <div className="modal-footer">
            <span className="muted">Restoring creates a new version after you save.</span>
            <button
              className="button primary"
              disabled={!selected || selected.version === node.version}
              onClick={() => {
                if (selected) restore(selected)
              }}
            >
              Restore to editor
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
