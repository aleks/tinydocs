import { useState } from 'react'
import { X } from 'lucide-react'
import { Modal } from '../../shared/ui/Modal'
import { api } from '../../shared/api'
import type { DocNode, Project, Workspace } from '../../shared/types'
import { parentOptions } from './hierarchy'
import { LocationPicker } from './LocationPicker'

export type Dialog =
  | { type: 'project'; project?: Project }
  | { type: 'create'; projectId: number; parentId: number | null; kind: 'page' | 'folder' }
  | { type: 'organize'; node: DocNode }
  | { type: 'delete'; node?: DocNode; project?: Project }

export function DocumentDialog({
  dialog,
  data,
  close,
  accepted,
}: {
  dialog: Dialog
  data: Workspace
  close: () => void
  accepted: (node?: DocNode, project?: Project, deleted?: boolean) => void
}) {
  const [title, setTitle] = useState(
    dialog.type === 'project'
      ? dialog.project?.name || ''
      : dialog.type === 'organize'
        ? dialog.node.title
        : '',
  )
  const [parent, setParent] = useState<number | null>(
    dialog.type === 'organize' ? dialog.node.parent_id : null,
  )
  const [saving, setSaving] = useState(false),
    [error, setError] = useState('')
  const deleting = dialog.type === 'delete'
  const label = deleting
    ? `Delete ${dialog.node?.kind || 'project'}`
    : dialog.type === 'project'
      ? `${dialog.project ? 'Rename' : 'New'} project`
      : dialog.type === 'create'
        ? `New ${dialog.kind}`
        : 'Organize document'
  const original =
    dialog.type === 'project'
      ? dialog.project?.name || ''
      : dialog.type === 'organize'
        ? dialog.node.title
        : ''
  const changed =
    title !== original || (dialog.type === 'organize' && parent !== dialog.node.parent_id)
  const validLocation =
    dialog.type !== 'organize' ||
    parent === null ||
    parentOptions(data.nodes, dialog.node).some((n) => n.id === parent)
  const hasChildren =
    deleting &&
    (dialog.node
      ? data.nodes.some((n) => n.parent_id === dialog.node!.id)
      : data.nodes.some((n) => n.project_id === dialog.project?.id))

  async function submit() {
    if (saving || !validLocation || hasChildren || (!deleting && !title.trim())) return
    setSaving(true)
    setError('')
    try {
      if (dialog.type === 'project') {
        if (dialog.project) {
          await api.renameProject(dialog.project.id, title)
          accepted(undefined, { ...dialog.project, name: title })
        } else accepted(undefined, await api.createProject(title))
      } else if (dialog.type === 'create') {
        accepted(
          await api.createNode({
            project_id: dialog.projectId,
            parent_id: dialog.parentId,
            kind: dialog.kind,
            title,
            content: '',
          }),
        )
      } else if (dialog.type === 'organize') {
        accepted(
          await api.updateNode({
            ...dialog.node,
            title,
            parent_id: parent,
          }),
        )
      } else {
        if (dialog.node) await api.deleteNode(dialog.node)
        else if (dialog.project) await api.deleteProject(dialog.project.id)
        accepted(dialog.node, dialog.project, true)
      }
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed')
      setSaving(false)
    }
  }

  return (
    <Modal
      className={`modal ${dialog.type === 'organize' ? 'organize-modal' : ''}`}
      labelledBy="dialog-title"
      saving={saving}
      changed={changed}
      close={close}
      initialFocus={deleting ? '[data-cancel]' : 'input'}
    >
      {(requestClose) => (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="modal-heading">
            <h2 id="dialog-title">{label}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close dialog"
              onClick={requestClose}
              disabled={saving}
            >
              <X size={18} />
            </button>
          </div>
          {deleting ? (
            <p className="dialog-copy">
              {hasChildren ? (
                'This item contains child items. Move or delete them first. Nothing will be deleted.'
              ) : (
                <>
                  Permanently delete “{dialog.node?.title || dialog.project?.name}”?{' '}
                  {dialog.node?.kind === 'page' &&
                    'Its version history and annotations will also be deleted.'}{' '}
                  This cannot be undone.
                </>
              )}
            </p>
          ) : (
            <label className="field">
              {dialog.type === 'project' ? 'Project name' : 'Title'}
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={300}
                disabled={saving}
                placeholder={dialog.type === 'project' ? 'e.g. Engineering' : 'Give it a name…'}
              />
            </label>
          )}
          {dialog.type === 'organize' && (
            <LocationPicker
              nodes={data.nodes}
              node={dialog.node}
              project={
                data.projects.find((p) => p.id === dialog.node.project_id) || {
                  id: dialog.node.project_id,
                  name: 'Project',
                }
              }
              value={parent}
              onChange={setParent}
              disabled={saving}
            />
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-footer">
            <button
              type="button"
              className="button secondary"
              data-cancel
              onClick={requestClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`button ${deleting ? 'danger' : 'primary'}`}
              disabled={saving || hasChildren || !validLocation || (!deleting && !title.trim())}
            >
              {saving
                ? 'Saving…'
                : deleting
                  ? 'Delete permanently'
                  : dialog.type === 'create' || (dialog.type === 'project' && !dialog.project)
                    ? 'Create'
                    : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
