import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { BookOpen, Home, Menu, Plus, Search, X } from 'lucide-react'
import type { DocNode, NodeMove, Workspace } from '../shared/types'
import type { Dialog } from '../features/documents/Dialogs'
import { Appearance } from '../shared/ui/Appearance'
import { ancestors } from '../features/documents/hierarchy'
import { href, type View } from './routing'
import { SidebarTree } from './SidebarTree'

export function NavLink({
  view,
  navigate,
  children,
  className = '',
}: {
  view: View
  navigate: (v: View) => void
  children: ReactNode
  className?: string
}) {
  function click(e: MouseEvent<HTMLAnchorElement>) {
    if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault()
      navigate(view)
    }
  }
  return (
    <a href={href(view)} onClick={click} className={className}>
      {children}
    </a>
  )
}

export function AppShell({
  data,
  view,
  navigate,
  newProject,
  query,
  setQuery,
  children,
  loading,
  error,
  refresh,
  openDialog,
  moveNode,
  treePending,
}: {
  data: Workspace
  view: View
  navigate: (v: View) => void
  newProject: () => void
  query: string
  setQuery: (q: string) => void
  children: ReactNode
  loading: boolean
  error: string
  refresh: () => void
  openDialog?: (dialog: Dialog) => void
  moveNode?: (node: DocNode, move: NodeMove) => Promise<boolean>
  treePending?: boolean
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!sidebarOpen) return
    closeButton.current?.focus()
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false)
        menuButton.current?.focus()
      }
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [sidebarOpen])
  const node = view.type === 'node' ? data.nodes.find((n) => n.id === view.id) : undefined
  const project = data.projects.find(
    (p) => p.id === (view.type === 'project' ? view.id : node?.project_id),
  )
  const path = node ? ancestors(data.nodes, node) : []
  const go = (v: View) => {
    navigate(v)
    setSidebarOpen(false)
  }
  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <button
          className="icon-button mobile-sidebar-close"
          ref={closeButton}
          aria-label="Close navigation"
          onClick={() => {
            setSidebarOpen(false)
            menuButton.current?.focus()
          }}
        >
          <X size={18} />
        </button>
        <button className="brand" onClick={() => go({ type: 'home' })}>
          <BookOpen size={27} className="brand-icon" />
          TinyDocs<span className="local-badge">LOCAL</span>
        </button>
        <div className="sidebar-search">
          <Search size={15} />
          <input
            aria-label="Search documentation"
            placeholder="Search documentation…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button className="icon-button" aria-label="Clear search" onClick={() => setQuery('')}>
              <X size={13} />
            </button>
          )}
        </div>
        <nav aria-label="Main navigation">
          <NavLink
            view={{ type: 'home' }}
            navigate={go}
            className={`nav-item home-nav ${view.type === 'home' && !query ? 'selected' : ''}`}
          >
            <Home size={17} />
            Overview
            <span className="nav-count">{data.nodes.filter((n) => n.kind === 'page').length}</span>
          </NavLink>
          <div className="nav-section">
            <span>
              Projects <small>{data.projects.length}</small>
            </span>
            <button
              className="icon-button"
              aria-label="New project"
              title="New project"
              onClick={newProject}
            >
              <Plus size={14} />
            </button>
          </div>
          <SidebarTree
            data={data}
            view={view}
            navigate={go}
            openDialog={openDialog}
            moveNode={moveNode}
            pending={treePending}
          />
          {!data.projects.length && (
            <button className="nav-empty" onClick={newProject}>
              Create a project <Plus size={13} />
            </button>
          )}
        </nav>
        <div className="sidebar-footer">
          <span className="connection">
            <span className={`connection-dot ${error ? '' : 'online'}`} />
            {treePending ? 'Moving…' : loading ? 'Loading…' : error ? 'Offline' : 'Local workspace'}
          </span>
          <Appearance />
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="topbar-navigation">
            <button
              className="icon-button mobile-menu"
              ref={menuButton}
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={19} />
            </button>
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <ol>
                <li>
                  <NavLink view={{ type: 'home' }} navigate={go}>
                    Workspace
                  </NavLink>
                </li>
                {project && (
                  <li>
                    <span className="slash">/</span>
                    <NavLink view={{ type: 'project', id: project.id }} navigate={go}>
                      <span className="truncate">{project.name}</span>
                    </NavLink>
                  </li>
                )}
                {path.map((n) => (
                  <li key={n.id}>
                    <span className="slash">/</span>
                    <NavLink view={{ type: 'node', id: n.id }} navigate={go}>
                      <span className="truncate">{n.title}</span>
                    </NavLink>
                  </li>
                ))}
                {node && (
                  <li>
                    <span className="slash">/</span>
                    <span className="truncate" aria-current="page" title={node.title}>
                      {node.title}
                    </span>
                  </li>
                )}
              </ol>
            </nav>
          </div>
          <span className="topbar-label">
            <span className="tiny-square" />
            Personal workspace
          </span>
        </header>
        {error && (
          <div className="error-banner" role="alert">
            {error}
            <button className="button secondary" onClick={refresh}>
              Retry
            </button>
          </div>
        )}
        <div
          className="page-content"
          inert={treePending || undefined}
          aria-busy={treePending || undefined}
        >
          {children}
        </div>
      </main>
    </div>
  )
}
