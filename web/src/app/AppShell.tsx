import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Home,
  Menu,
  Plus,
  Search,
  X,
} from 'lucide-react'
import type { DocNode, Workspace } from '../shared/types'
import { Appearance } from '../shared/ui/Appearance'
import { ancestors } from '../features/documents/hierarchy'
import { href, type View } from './routing'
import { useTreeExpansion, type TreeKey } from './useTreeExpansion'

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

function Branch({
  node,
  nodes,
  active,
  navigate,
  expanded,
  toggle,
}: {
  node: DocNode
  nodes: DocNode[]
  active?: number
  navigate: (v: View) => void
  expanded: ReadonlySet<TreeKey>
  toggle: (key: TreeKey) => void
}) {
  const children = nodes.filter((n) => n.parent_id === node.id)
  const key: TreeKey = `node:${node.id}`
  const isOpen = expanded.has(key)
  return (
    <li>
      <div className={`tree-row ${active === node.id ? 'selected' : ''}`}>
        {children.length > 0 ? (
          <button
            className="tree-toggle"
            aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${node.title}`}
            aria-expanded={isOpen}
            onClick={() => toggle(key)}
          >
            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        ) : (
          <span className="tree-spacer" />
        )}
        <NavLink view={{ type: 'node', id: node.id }} navigate={navigate}>
          {node.kind === 'folder' ? <Folder size={15} /> : <FileText size={15} />}
          <span className="truncate" title={node.title}>
            {node.title}
          </span>
        </NavLink>
      </div>
      {isOpen && children.length > 0 && (
        <ul>
          {children.map((child) => (
            <Branch
              key={child.id}
              node={child}
              nodes={nodes}
              active={active}
              navigate={navigate}
              expanded={expanded}
              toggle={toggle}
            />
          ))}
        </ul>
      )}
    </li>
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
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { expanded, toggle } = useTreeExpansion()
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
          {data.projects.map((p, i) => {
            const roots = data.nodes.filter((n) => n.project_id === p.id && n.parent_id === null)
            const key: TreeKey = `project:${p.id}`
            const isOpen = expanded.has(key)
            return (
              <div className="project-tree" key={p.id}>
                <div
                  className={`tree-row project-row ${project?.id === p.id && view.type === 'project' ? 'selected' : ''}`}
                >
                  {roots.length > 0 ? (
                    <button
                      className="tree-toggle"
                      aria-label={`${isOpen ? 'Collapse' : 'Expand'} project ${p.name}`}
                      aria-expanded={isOpen}
                      onClick={() => toggle(key)}
                    >
                      {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                  ) : (
                    <span className="tree-spacer" />
                  )}
                  <NavLink view={{ type: 'project', id: p.id }} navigate={go}>
                    <Folder size={16} className={`color-${i % 5}`} />
                    <span className="truncate" title={p.name}>
                      {p.name}
                    </span>
                  </NavLink>
                </div>
                {isOpen && roots.length > 0 && (
                  <ul className="tree">
                    {roots.map((n) => (
                      <Branch
                        key={n.id}
                        node={n}
                        nodes={data.nodes}
                        active={node?.id}
                        navigate={go}
                        expanded={expanded}
                        toggle={toggle}
                      />
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
          {!data.projects.length && (
            <button className="nav-empty" onClick={newProject}>
              Create a project <Plus size={13} />
            </button>
          )}
        </nav>
        <div className="sidebar-footer">
          <span className="connection">
            <span className={`connection-dot ${error ? '' : 'online'}`} />
            {loading ? 'Loading…' : error ? 'Offline' : 'Local workspace'}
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
        <div className="page-content">{children}</div>
      </main>
    </div>
  )
}
