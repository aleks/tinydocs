import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, FileText, Folder, MoreHorizontal } from 'lucide-react'
import type { DocNode, NodeMove, Project, Workspace } from '../shared/types'
import type { Dialog } from '../features/documents/Dialogs'
import { ancestors, siblingOrder } from '../features/documents/hierarchy'
import { href, type View } from './routing'
import { useTreeExpansion, type TreeKey } from './useTreeExpansion'
import './sidebar-tree.css'

interface Props {
  data: Workspace
  view: View
  navigate: (view: View) => void
  openDialog?: (dialog: Dialog) => void
  moveNode?: (node: DocNode, move: NodeMove) => Promise<boolean>
  pending?: boolean
}
interface MenuState {
  node?: DocNode
  project: Project
  x: number
  y: number
  trigger: HTMLElement
}
interface Drop {
  id: number
  placement: NodeMove['placement']
  project: boolean
}
const DRAG_TYPE = 'application/x-tinydocs-node'

function ContextMenu({
  menu,
  close,
  actions,
}: {
  menu: MenuState
  close: () => void
  actions: { label: string; disabled?: boolean; run: () => void }[]
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    el.style.left = `${Math.max(4, Math.min(menu.x, innerWidth - rect.width - 4))}px`
    el.style.top = `${Math.max(4, Math.min(menu.y, innerHeight - rect.height - 4))}px`
    el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [menu])
  useEffect(() => {
    const dismiss = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const scroll = () => close()
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('resize', scroll)
    window.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('resize', scroll)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [close])
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.stopPropagation()
      menu.trigger.focus()
      if (e.key === 'Escape') {
        e.preventDefault()
      }
      close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const buttons = [
      ...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []),
    ]
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const index =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? buttons.length - 1
          : (current + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
    buttons[index]?.focus()
  }
  return createPortal(
    <div
      ref={ref}
      className="tree-context-menu"
      role="menu"
      tabIndex={-1}
      aria-label={`Actions for ${menu.node?.title ?? menu.project.name}`}
      onKeyDown={key}
    >
      {actions.map((action) => (
        <button
          key={action.label}
          role="menuitem"
          disabled={action.disabled}
          onClick={() => {
            menu.trigger.focus()
            close()
            action.run()
          }}
        >
          {action.label}
        </button>
      ))}
    </div>,
    document.body,
  )
}

export function SidebarTree({
  data,
  view,
  navigate,
  openDialog,
  moveNode,
  pending = false,
}: Props) {
  const { expanded, toggle, expand } = useTreeExpansion()
  const [menu, setMenu] = useState<MenuState>()
  const [drop, setDrop] = useState<Drop>()
  // Only a drag originating in this mounted sidebar can move data. Never accept
  // files, links, text or another tab's stale IDs from the transfer payload.
  const dragged = useRef<DocNode | undefined>(undefined)
  function clearDrag() {
    dragged.current = undefined
    setDrop(undefined)
  }
  useEffect(() => {
    window.addEventListener('dragend', clearDrag)
    window.addEventListener('drop', clearDrag)
    window.addEventListener('blur', clearDrag)
    return () => {
      window.removeEventListener('dragend', clearDrag)
      window.removeEventListener('drop', clearDrag)
      window.removeEventListener('blur', clearDrag)
    }
  }, [])
  function showMenu(e: MouseEvent<HTMLElement>, project: Project, node?: DocNode) {
    if (!openDialog) return
    e.preventDefault()
    e.stopPropagation()
    const trigger = e.currentTarget
    const rect = trigger.getBoundingClientRect()
    setMenu({ project, node, trigger, x: e.clientX || rect.left, y: e.clientY || rect.bottom })
  }
  function keyboardMenu(e: KeyboardEvent<HTMLElement>, project: Project, node?: DocNode) {
    if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
      if (!openDialog) return
      e.preventDefault()
      e.stopPropagation()
      const rect = e.currentTarget.getBoundingClientRect()
      setMenu({ project, node, trigger: e.currentTarget, x: rect.left, y: rect.bottom })
    }
  }
  function valid(project: Project, target?: DocNode) {
    const source = dragged.current
    return (
      !pending &&
      !!moveNode &&
      !!source &&
      source.project_id === project.id &&
      (!target ||
        (target.id !== source.id && !ancestors(data.nodes, target).some((n) => n.id === source.id)))
    )
  }
  function over(e: DragEvent<HTMLElement>, project: Project, target?: DocNode) {
    e.stopPropagation()
    if (!valid(project, target)) {
      // Suppress the browser's file/link navigation default as well as writes.
      e.preventDefault()
      e.dataTransfer.dropEffect = 'none'
      setDrop(undefined)
      return
    }
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientY - rect.top) / rect.height
    setDrop({
      id: target?.id ?? project.id,
      project: !target,
      placement: !target ? 'root' : ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside',
    })
  }
  async function perform(node: DocNode, move: NodeMove) {
    if (!moveNode || pending) return
    const ok = await moveNode(node, move)
    if (!ok) return
    const target = data.nodes.find((n) => n.id === move.target_id)
    const parent =
      move.placement === 'inside' ? target : data.nodes.find((n) => n.id === target?.parent_id)
    expand([
      `project:${node.project_id}`,
      ...(parent
        ? [...ancestors(data.nodes, parent), parent].map((n) => `node:${n.id}` as TreeKey)
        : []),
    ])
  }
  function dropped(e: DragEvent<HTMLElement>, project: Project, target?: DocNode) {
    e.stopPropagation()
    e.preventDefault()
    const source = dragged.current
    const current = drop
    if (
      source &&
      current &&
      current.id === (target?.id ?? project.id) &&
      current.project === !target &&
      valid(project, target)
    ) {
      void perform(source, {
        placement: current.placement,
        ...(target ? { target_id: target.id } : {}),
      })
    }
    clearDrag()
  }
  function linkClick(e: MouseEvent<HTMLAnchorElement>, next: View) {
    if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
      e.preventDefault()
      navigate(next)
    }
  }
  function branch(node: DocNode, project: Project) {
    const children = data.nodes.filter((n) => n.parent_id === node.id).sort(siblingOrder)
    const key: TreeKey = `node:${node.id}`
    const isOpen = expanded.has(key)
    const placement = drop && !drop.project && drop.id === node.id ? drop.placement : ''
    return (
      <li key={node.id} className={`tree-branch drop-${placement}`}>
        <div
          className={`tree-row ${view.type === 'node' && view.id === node.id ? 'selected' : ''}`}
          onDragOver={(e) => over(e, project, node)}
          onDrop={(e) => dropped(e, project, node)}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(undefined)
          }}
        >
          {children.length ? (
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
          <a
            href={href({ type: 'node', id: node.id })}
            draggable={!!moveNode && !pending}
            onClick={(e) => linkClick(e, { type: 'node', id: node.id })}
            onContextMenu={(e) => showMenu(e, project, node)}
            onKeyDown={(e) => keyboardMenu(e, project, node)}
            onDragStart={(e) => {
              if (!moveNode || pending) {
                e.preventDefault()
                return
              }
              dragged.current = node
              setMenu(undefined)
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData(DRAG_TYPE, String(node.id))
            }}
            onDragEnd={clearDrag}
          >
            {node.kind === 'folder' ? <Folder size={15} /> : <FileText size={15} />}
            <span className="truncate" title={node.title}>
              {node.title}
            </span>
          </a>
          {openDialog && (
            <button
              className="icon-button tree-actions"
              aria-label={`Actions for ${node.title}`}
              aria-haspopup="menu"
              disabled={pending}
              onClick={(e) => showMenu(e, project, node)}
            >
              <MoreHorizontal size={14} />
            </button>
          )}
        </div>
        {isOpen && children.length > 0 && <ul>{children.map((n) => branch(n, project))}</ul>}
      </li>
    )
  }
  const siblings = menu?.node
    ? data.nodes
        .filter((n) => n.project_id === menu.project.id && n.parent_id === menu.node!.parent_id)
        .sort(siblingOrder)
    : []
  const index = siblings.findIndex((n) => n.id === menu?.node?.id)
  return (
    <>
      {data.projects.map((project, i) => {
        const roots = data.nodes
          .filter((n) => n.project_id === project.id && n.parent_id === null)
          .sort(siblingOrder)
        const key: TreeKey = `project:${project.id}`
        const isOpen = expanded.has(key)
        return (
          <div className="project-tree" key={project.id}>
            <div
              className={`tree-row project-row ${view.type === 'project' && view.id === project.id ? 'selected' : ''} ${drop?.project && drop.id === project.id ? 'drop-root' : ''}`}
              onDragOver={(e) => over(e, project)}
              onDrop={(e) => dropped(e, project)}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(undefined)
              }}
            >
              {roots.length ? (
                <button
                  className="tree-toggle"
                  aria-label={`${isOpen ? 'Collapse' : 'Expand'} project ${project.name}`}
                  aria-expanded={isOpen}
                  onClick={() => toggle(key)}
                >
                  {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
              ) : (
                <span className="tree-spacer" />
              )}
              <a
                href={href({ type: 'project', id: project.id })}
                onClick={(e) => linkClick(e, { type: 'project', id: project.id })}
                draggable={false}
                onContextMenu={(e) => showMenu(e, project)}
                onKeyDown={(e) => keyboardMenu(e, project)}
              >
                <Folder size={16} className={`color-${i % 5}`} />
                <span className="truncate" title={project.name}>
                  {project.name}
                </span>
              </a>
              {openDialog && (
                <button
                  className="icon-button tree-actions"
                  aria-label={`Actions for project ${project.name}`}
                  aria-haspopup="menu"
                  disabled={pending}
                  onClick={(e) => showMenu(e, project)}
                >
                  <MoreHorizontal size={14} />
                </button>
              )}
            </div>
            {isOpen && roots.length > 0 && (
              <ul className="tree">{roots.map((n) => branch(n, project))}</ul>
            )}
          </div>
        )
      })}
      {menu && (
        <ContextMenu
          menu={menu}
          close={() => setMenu(undefined)}
          actions={[
            {
              label: 'New page inside',
              disabled: pending,
              run: () => {
                expand([
                  `project:${menu.project.id}`,
                  ...(menu.node ? [`node:${menu.node.id}` as TreeKey] : []),
                ])
                openDialog?.({
                  type: 'create',
                  projectId: menu.project.id,
                  parentId: menu.node?.id ?? null,
                  kind: 'page',
                })
              },
            },
            {
              label: 'New folder inside',
              disabled: pending,
              run: () => {
                expand([
                  `project:${menu.project.id}`,
                  ...(menu.node ? [`node:${menu.node.id}` as TreeKey] : []),
                ])
                openDialog?.({
                  type: 'create',
                  projectId: menu.project.id,
                  parentId: menu.node?.id ?? null,
                  kind: 'folder',
                })
              },
            },
            ...(menu.node
              ? [
                  {
                    label: 'Move up',
                    disabled: pending || index <= 0 || !moveNode,
                    run: () =>
                      void perform(menu.node!, {
                        placement: 'before',
                        target_id: siblings[index - 1].id,
                      }),
                  },
                  {
                    label: 'Move down',
                    disabled: pending || index < 0 || index >= siblings.length - 1 || !moveNode,
                    run: () =>
                      void perform(menu.node!, {
                        placement: 'after',
                        target_id: siblings[index + 1].id,
                      }),
                  },
                  {
                    label: 'Rename or move',
                    disabled: pending,
                    run: () => openDialog?.({ type: 'organize', node: menu.node! }),
                  },
                  {
                    label: 'Delete',
                    disabled: pending,
                    run: () => openDialog?.({ type: 'delete', node: menu.node! }),
                  },
                ]
              : []),
          ]}
        />
      )}
    </>
  )
}
