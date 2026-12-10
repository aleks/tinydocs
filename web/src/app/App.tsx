import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { api } from '../shared/api'
import type { DocNode, NodeMove, Project, Revision, Workspace } from '../shared/types'
import { AppShell } from './AppShell'
import { href, parseHash, type View } from './routing'
import { DocumentDialog, type Dialog } from '../features/documents/Dialogs'
import { ContainerView, NodeList, Overview } from '../features/documents/DocumentView'
import { plainText } from '../features/documents/hierarchy'
import { History } from '../features/documents/History'
const PageEditor = lazy(() =>
  import('../features/editor/PageEditor').then((m) => ({ default: m.PageEditor })),
)

export function App() {
  const [data, setData] = useState<Workspace>({ projects: [], nodes: [] })
  const [view, setView] = useState<View>(() => parseHash(location.hash))
  const [loading, setLoading] = useState(true),
    [error, setError] = useState('')
  const [query, setQuery] = useState(''),
    [dialog, setDialog] = useState<Dialog>()
  const [editing, setEditing] = useState<{ node: DocNode; initial?: Revision }>()
  const [historyNode, setHistoryNode] = useState<DocNode>()
  const dirty = useRef(false),
    busy = useRef(false),
    currentHash = useRef(href(view))
  const requestSequence = useRef(0)
  const treeWriting = useRef(false)
  const [treePending, setTreePending] = useState(false)

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const sequence = ++requestSequence.current
    try {
      const next = await api.workspace(signal)
      if (
        sequence === requestSequence.current &&
        !signal?.aborted &&
        !dirty.current &&
        !busy.current &&
        !treeWriting.current
      ) {
        setData(next)
        setError('')
        setLoading(false)
      }
    } catch (e) {
      if (sequence === requestSequence.current && !signal?.aborted) {
        setError(e instanceof Error ? e.message : 'Could not load workspace')
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    const focus = () => {
      void refresh(controller.signal)
    }
    window.addEventListener('focus', focus)
    return () => {
      controller.abort()
      window.removeEventListener('focus', focus)
    }
  }, [refresh])

  const onDirty = useCallback((value: boolean) => {
    dirty.current = value
  }, [])
  const onBusy = useCallback((value: boolean) => {
    busy.current = value
  }, [])
  const canLeave = useCallback(
    () =>
      !busy.current &&
      !treeWriting.current &&
      (!dirty.current || confirm('Discard unsaved changes?')),
    [],
  )
  const resetEditor = useCallback(() => {
    dirty.current = false
    setEditing(undefined)
  }, [])

  useEffect(() => {
    const change = () => {
      if (!canLeave()) {
        history.replaceState(null, '', currentHash.current)
        return
      }
      const next = parseHash(location.hash)
      currentHash.current = href(next)
      resetEditor()
      setDialog(undefined)
      setHistoryNode(undefined)
      setQuery('')
      setView(next)
    }
    const unload = (e: BeforeUnloadEvent) => {
      if (dirty.current || busy.current || treeWriting.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('hashchange', change)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('hashchange', change)
      window.removeEventListener('beforeunload', unload)
    }
  }, [canLeave, resetEditor])

  function navigate(next: View) {
    if (!canLeave()) return
    resetEditor()
    setQuery('')
    setView(next)
    currentHash.current = href(next)
    if (location.hash !== href(next)) history.pushState(null, '', href(next))
    window.scrollTo(0, 0)
  }

  function accepted(node?: DocNode, project?: Project, deleted?: boolean) {
    // Invalidate in-flight reads before applying an accepted write. Never retry writes.
    requestSequence.current++
    setData((old) => ({
      projects: project
        ? deleted
          ? old.projects.filter((p) => p.id !== project.id)
          : [...old.projects.filter((p) => p.id !== project.id), project]
        : old.projects,
      nodes: node
        ? deleted
          ? old.nodes.filter((n) => n.id !== node.id)
          : [...old.nodes.filter((n) => n.id !== node.id), node]
        : old.nodes,
    }))
    dirty.current = false
    setEditing(undefined)
    if (node)
      navigate(
        deleted
          ? node.parent_id
            ? { type: 'node', id: node.parent_id }
            : { type: 'project', id: node.project_id }
          : { type: 'node', id: node.id },
      )
    else if (project) navigate(deleted ? { type: 'home' } : { type: 'project', id: project.id })
    void refresh()
  }

  const node = view.type === 'node' ? data.nodes.find((n) => n.id === view.id) : undefined
  const project = data.projects.find(
    (p) => p.id === (view.type === 'project' ? view.id : node?.project_id),
  )
  const search = query.trim().toLocaleLowerCase()
  const matches = search
    ? data.nodes.filter((n) =>
        `${n.title} ${plainText(n.content)}`.toLocaleLowerCase().includes(search),
      )
    : []

  function searchQuery(q: string) {
    if (treeWriting.current) return
    if (editing && !canLeave()) return
    resetEditor()
    setQuery(q)
  }

  function treeAvailable() {
    if (busy.current || dirty.current || editing || dialog || historyNode || treeWriting.current) {
      setError('Finish editing or close the open dialog before organizing the sidebar.')
      return false
    }
    return true
  }
  async function moveNode(source: DocNode, move: NodeMove) {
    if (!treeAvailable()) return false
    const project = data.projects.find((p) => p.id === source.project_id)
    if (!project?.tree_version) {
      setError('Refresh the workspace before moving items.')
      return false
    }
    treeWriting.current = true
    setTreePending(true)
    requestSequence.current++
    try {
      const next = await api.moveNode(source, project.tree_version, move)
      requestSequence.current++
      setData((old) => ({
        projects: old.projects.map((p) => (p.id === next.project.id ? next.project : p)),
        nodes: [...old.nodes.filter((n) => n.project_id !== next.project.id), ...next.nodes],
      }))
      setError('')
      return true
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : 'Move could not be confirmed'}. Refresh the workspace and check the location before trying again.`,
      )
      return false
    } finally {
      treeWriting.current = false
      setTreePending(false)
    }
  }

  return (
    <AppShell
      data={data}
      view={view}
      navigate={navigate}
      newProject={() => {
        if (canLeave()) {
          resetEditor()
          setDialog({ type: 'project' })
        }
      }}
      query={query}
      setQuery={searchQuery}
      loading={loading}
      error={error}
      refresh={() => void refresh()}
      treePending={treePending}
      moveNode={moveNode}
      openDialog={(next) => {
        if (treeAvailable()) setDialog(next)
      }}
    >
      {loading ? (
        <div className="loading-state" role="status">
          Opening your workspace…
        </div>
      ) : editing ? (
        <Suspense fallback={<p role="status">Loading editor…</p>}>
          <PageEditor
            key={editing.node.id}
            node={editing.node}
            initial={editing.initial}
            onDirty={onDirty}
            onBusy={onBusy}
            saved={(n) => {
              busy.current = false
              accepted(n)
            }}
            cancel={() => {
              if (canLeave()) resetEditor()
            }}
          />
        </Suspense>
      ) : search ? (
        <>
          <div className="page-heading">
            <div>
              <div className="eyebrow">WORKSPACE SEARCH</div>
              <h1>
                <Search size={24} />
                Search results
              </h1>
              <p className="page-subtitle">
                {matches.length} results for “{query}”
              </p>
            </div>
          </div>
          <NodeList nodes={matches} data={data} navigate={navigate} showProject />
          {!matches.length && (
            <div className="empty-inline">
              No matches. Try another title or a phrase from your pages.
            </div>
          )}
        </>
      ) : view.type === 'home' ? (
        <Overview data={data} navigate={navigate} setDialog={setDialog} />
      ) : project && (view.type === 'project' || node) ? (
        <ContainerView
          project={project}
          node={node}
          data={data}
          navigate={navigate}
          setDialog={setDialog}
          edit={() => {
            if (node) setEditing({ node })
          }}
          history={() => setHistoryNode(node)}
          onDirty={onDirty}
          onBusy={onBusy}
        />
      ) : (
        <div className="welcome">
          <h1>That document isn’t here.</h1>
          <p>It may have been deleted, or the link is out of date.</p>
          <button className="button secondary" onClick={() => navigate({ type: 'home' })}>
            Back to workspace
          </button>
        </div>
      )}
      {dialog && (
        <DocumentDialog
          dialog={dialog}
          data={data}
          close={() => setDialog(undefined)}
          accepted={accepted}
        />
      )}
      {historyNode && (
        <History
          node={historyNode}
          close={() => setHistoryNode(undefined)}
          restore={(revision) => {
            setEditing({ node: historyNode, initial: revision })
            setHistoryNode(undefined)
          }}
        />
      )}
    </AppShell>
  )
}
