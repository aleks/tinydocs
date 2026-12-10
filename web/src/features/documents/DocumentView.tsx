import {
  BookOpen,
  FileText,
  Folder,
  Plus,
  ArrowUpRight,
  Pencil,
  History as HistoryIcon,
  FolderInput,
  Trash2,
} from 'lucide-react'
import type { DocNode, Project, Workspace } from '../../shared/types'
import { hasDocumentContent } from '../../shared/content'
import { AnnotatedDocument } from '../annotations/AnnotatedDocument'
import { plainText, siblingOrder } from './hierarchy'
import { NavLink } from '../../app/AppShell'
import type { View } from '../../app/routing'
import type { Dialog } from './Dialogs'
import type { ReactNode } from 'react'

export function NodeList({
  nodes,
  navigate,
  data,
  showProject = false,
}: {
  nodes: DocNode[]
  navigate: (v: View) => void
  data: Workspace
  showProject?: boolean
}) {
  return (
    <div className="document-list">
      {nodes.map((n) => (
        <NavLink
          key={n.id}
          view={{ type: 'node', id: n.id }}
          navigate={navigate}
          className="document-row"
        >
          <span className={`document-icon ${n.kind}`}>
            {n.kind === 'folder' ? <Folder size={19} /> : <FileText size={19} />}
          </span>
          <span className="document-row-text">
            <strong>{n.title}</strong>
            <small>
              {showProject
                ? data.projects.find((p) => p.id === n.project_id)?.name
                : n.kind === 'folder'
                  ? `${data.nodes.filter((c) => c.parent_id === n.id).length} child items`
                  : plainText(n.content).slice(0, 110) || 'An empty page, full of possibilities.'}
            </small>
          </span>
          <span className="row-date">
            {new Date(n.updated_at).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}
          </span>
          <ArrowUpRight size={15} className="row-arrow" />
        </NavLink>
      ))}
    </div>
  )
}

export function Overview({
  data,
  navigate,
  setDialog,
}: {
  data: Workspace
  navigate: (v: View) => void
  setDialog: (d: Dialog) => void
}) {
  const pages = data.nodes.filter((n) => n.kind === 'page')
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR KNOWLEDGE, TOGETHER</div>
          <h1>Workspace</h1>
          <p className="page-subtitle">A little structure. A lot of clarity.</p>
        </div>
        <button className="button primary" onClick={() => setDialog({ type: 'project' })}>
          <Plus size={15} />
          New project
        </button>
      </div>
      {!data.projects.length ? (
        <div className="welcome">
          <span className="welcome-icon">
            <BookOpen size={34} strokeWidth={1.4} />
          </span>
          <h2>A home for what you know.</h2>
          <p>
            Keep your guides, ideas, and decisions in one quiet place.
            <br />
            Start with a project, then make it your own.
          </p>
          <button className="button primary" onClick={() => setDialog({ type: 'project' })}>
            <Plus size={15} />
            Create your first project
          </button>
          <div className="welcome-features">
            <span>
              <Folder size={17} />
              Projects & folders
            </span>
            <span>
              <FileText size={17} />
              Pages within pages
            </span>
            <span>
              <Pencil size={17} />
              Write, naturally
            </span>
          </div>
        </div>
      ) : (
        <>
          <div className="section-heading">
            <h2>
              <Folder size={16} />
              Projects <span className="count">{data.projects.length}</span>
            </h2>
          </div>
          <div className="project-grid">
            {data.projects.map((p, i) => (
              <NavLink
                key={p.id}
                view={{ type: 'project', id: p.id }}
                navigate={navigate}
                className="project-card"
              >
                <span className={`project-card-icon color-${i % 5}`}>
                  <Folder size={22} strokeWidth={1.6} />
                </span>
                <h2>{p.name}</h2>
                <p>
                  {pages.filter((n) => n.project_id === p.id).length} pages <span>·</span>{' '}
                  {data.nodes.filter((n) => n.project_id === p.id && n.kind === 'folder').length}{' '}
                  folders
                </p>
                <ArrowUpRight size={16} className="project-arrow" />
              </NavLink>
            ))}
          </div>
          <div className="section-heading recent-heading">
            <h2>
              <HistoryIcon size={16} />
              Recently updated
            </h2>
            <span className="muted">{pages.length} pages in your workspace</span>
          </div>
          {pages.length ? (
            <NodeList
              nodes={[...pages]
                .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
                .slice(0, 8)}
              navigate={navigate}
              data={data}
              showProject
            />
          ) : (
            <div className="empty-inline">
              Your first page is waiting. Open a project to start writing.
            </div>
          )}
        </>
      )}
    </>
  )
}

export function ContainerView({
  project,
  node,
  data,
  navigate,
  setDialog,
  edit,
  history,
  onDirty,
  onBusy,
}: {
  project: Project
  node?: DocNode
  data: Workspace
  navigate: (v: View) => void
  setDialog: (d: Dialog) => void
  edit: () => void
  history: () => void
  onDirty: (dirty: boolean) => void
  onBusy: (busy: boolean) => void
}) {
  const children = data.nodes
    .filter((n) => n.project_id === project.id && n.parent_id === (node?.id || null))
    .sort(siblingOrder)
  const page = node?.kind === 'page'
  function create(kind: 'folder' | 'page') {
    setDialog({ type: 'create', projectId: project.id, parentId: node?.id || null, kind })
  }
  function documentActions(annotationsButton?: ReactNode) {
    return (
      <div className="document-actions">
        {node ? (
          <button className="text-button" onClick={() => setDialog({ type: 'organize', node })}>
            <FolderInput size={14} /> Rename or move
          </button>
        ) : (
          <button className="text-button" onClick={() => setDialog({ type: 'project', project })}>
            <Pencil size={13} /> Rename project
          </button>
        )}
        {annotationsButton}
        <button
          className="text-button danger-text"
          onClick={() => setDialog({ type: 'delete', node, project: node ? undefined : project })}
        >
          <Trash2 size={13} /> Delete
        </button>
      </div>
    )
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{node ? node.kind.toUpperCase() : 'PROJECT'}</div>
          <h1>
            {node?.kind === 'folder' ? (
              <Folder size={25} className="heading-icon" />
            ) : !node ? (
              <BookOpen size={25} className="heading-icon" />
            ) : null}
            {node?.title || project.name}
          </h1>
          <p className="page-subtitle">
            {page
              ? `Updated ${new Date(node.updated_at).toLocaleString()} · Version ${node.version}`
              : `${children.length} items · A place for everything you know.`}
          </p>
        </div>
        <div className="heading-actions">
          {page ? (
            <>
              <button className="button secondary" onClick={history}>
                <HistoryIcon size={14} />
                <span className="action-label">History</span>
              </button>
              <button className="button primary" onClick={edit}>
                <Pencil size={14} />
                Edit page
              </button>
            </>
          ) : (
            <>
              <button className="button secondary" onClick={() => create('folder')}>
                <Folder size={14} />
                New folder
              </button>
              <button className="button primary" onClick={() => create('page')}>
                <Plus size={14} />
                New page
              </button>
            </>
          )}
        </div>
      </div>
      {page ? (
        <AnnotatedDocument
          key={`${node.id}:${node.version}`}
          node={node}
          onDirty={onDirty}
          onBusy={onBusy}
          renderActions={documentActions}
        >
          {!hasDocumentContent(node.content) && (
            <div className="empty-page">
              <FileText size={28} strokeWidth={1.3} />
              <h2>A fresh page.</h2>
              <p>Every good document starts with a first sentence.</p>
              <button className="button secondary" onClick={edit}>
                <Pencil size={14} />
                Start writing
              </button>
            </div>
          )}
        </AnnotatedDocument>
      ) : (
        documentActions()
      )}
      <div className="section-heading children-heading">
        <h2>
          {page ? 'Child pages & folders' : 'Documents'}
          <span className="count">{children.length}</span>
        </h2>
        {page && (
          <div className="heading-actions">
            <button className="text-button" onClick={() => create('folder')}>
              <Folder size={13} />
              New folder
            </button>
            <button className="text-button" onClick={() => create('page')}>
              <Plus size={14} />
              New child page
            </button>
          </div>
        )}
      </div>
      {children.length ? (
        <NodeList nodes={children} navigate={navigate} data={data} />
      ) : (
        <div className="empty-inline">
          <span>
            {page
              ? 'Go deeper. Add a child page to keep related knowledge together.'
              : 'Nothing here yet. Add a page or a folder to get started.'}
          </span>
          {!page && (
            <button className="text-button" onClick={() => create('page')}>
              Create a page <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      )}
    </>
  )
}
