import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Search,
  X,
} from 'lucide-react'
import type { DocNode, Project } from '../../shared/types'
import { ancestors, parentOptions } from './hierarchy'

type Location = number | null
interface TreeItem {
  id: Location
  parent: Location
  title: string
  path: string
  kind: 'project' | 'folder' | 'page'
  level: number
  position: number
  size: number
  childCount: number
}

export function LocationPicker({
  nodes,
  node,
  project,
  value,
  onChange,
  disabled = false,
}: {
  nodes: DocNode[]
  node: DocNode
  project: Project
  value: Location
  onChange: (value: Location) => void
  disabled?: boolean
}) {
  const labelId = useId(),
    helpId = useId()
  const options = useMemo(
    () =>
      parentOptions(nodes, node).sort(
        (a, b) =>
          Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
          a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) ||
          a.id - b.id,
      ),
    [nodes, node],
  )
  const pathFor = (item: DocNode) =>
    [project.name, ...ancestors(options, item).map((n) => n.title), item.title].join(' / ')
  const [expanded, setExpanded] = useState<Set<Location>>(() => {
    const parent = options.find((n) => n.id === value)
    return new Set([
      null,
      ...(parent ? [...ancestors(options, parent).map((n) => n.id), parent.id] : []),
    ])
  })
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState<Location>(value)
  const rows = useRef(new Map<Location, HTMLDivElement>())
  const viewport = useRef<HTMLDivElement>(null)
  const initialSelection = useRef(value)
  const search = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    const container = viewport.current,
      selected = rows.current.get(initialSelection.current)
    if (!container || !selected) return
    const bounds = container.getBoundingClientRect(),
      item = selected.getBoundingClientRect()
    // Reveal a deep current location without stealing focus or scrolling the dialog.
    if (item.bottom > bounds.bottom) container.scrollTop += item.bottom - bounds.bottom + 5
    else if (item.top < bounds.top) container.scrollTop -= bounds.top - item.top + 5
  }, [])
  const normalized = query.trim().toLocaleLowerCase()
  const matches = options.filter((n) => pathFor(n).toLocaleLowerCase().includes(normalized))
  const included = new Set(
    matches.flatMap((n) => [...ancestors(options, n).map((a) => a.id), n.id]),
  )
  const filtered = normalized ? options.filter((n) => included.has(n.id)) : options
  const children = new Map<Location, DocNode[]>()
  for (const item of filtered)
    children.set(item.parent_id, [...(children.get(item.parent_id) || []), item])
  const items: TreeItem[] = [
    {
      id: null,
      parent: null,
      title: 'Project root',
      path: project.name,
      kind: 'project',
      level: 1,
      position: 1,
      size: 1,
      childCount: children.get(null)?.length || 0,
    },
  ]
  const seen = new Set<number>()
  function append(parent: Location, level: number) {
    if (!expanded.has(parent)) return
    const siblings = children.get(parent) || []
    siblings.forEach((item, index) => {
      if (seen.has(item.id)) return
      seen.add(item.id)
      items.push({
        id: item.id,
        parent,
        title: item.title,
        path: pathFor(item),
        kind: item.kind,
        level,
        position: index + 1,
        size: siblings.length,
        childCount: children.get(item.id)?.length || 0,
      })
      append(item.id, level + 1)
    })
  }
  append(null, 2)
  const focusTarget = items.some((item) => item.id === focused)
    ? focused
    : (items.find((item) => item.id === value)?.id ?? null)
  const selected = options.find((item) => item.id === value)
  const valid = value === null || !!selected
  const selectedPath =
    value === null ? project.name : selected ? pathFor(selected) : 'Location no longer available'

  function focus(id: Location) {
    setFocused(id)
    rows.current.get(id)?.focus()
  }

  function toggle(id: Location) {
    if (disabled) return
    focus(id)
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function searchLocations(text: string) {
    setQuery(text)
    const term = text.trim().toLocaleLowerCase()
    if (term) {
      const matching = options.filter((item) => pathFor(item).toLocaleLowerCase().includes(term))
      setExpanded(
        (previous) =>
          new Set([
            ...previous,
            null,
            ...matching.flatMap((item) => ancestors(options, item).map((parent) => parent.id)),
          ]),
      )
    }
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>, item: TreeItem, index: number) {
    if (disabled || event.target !== event.currentTarget) return
    switch (event.key) {
      case 'ArrowDown':
        focus(items[Math.min(index + 1, items.length - 1)].id)
        break
      case 'ArrowUp':
        focus(items[Math.max(index - 1, 0)].id)
        break
      case 'Home':
        focus(null)
        break
      case 'End':
        focus(items[items.length - 1].id)
        break
      case 'ArrowRight':
        if (item.childCount) {
          if (!expanded.has(item.id)) toggle(item.id)
          else focus(items[index + 1].id)
        }
        break
      case 'ArrowLeft':
        if (item.childCount && expanded.has(item.id)) toggle(item.id)
        else if (item.id !== null) focus(item.parent)
        break
      case 'Enter':
      case ' ':
        onChange(item.id)
        break
      default:
        return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div className="location-picker">
      <span className="location-label" id={labelId}>
        Location
      </span>
      <p className="location-project">
        Browse within <strong>{project.name}</strong>
      </p>
      <div className="location-search">
        <Search size={15} aria-hidden="true" />
        <input
          ref={search}
          aria-label="Search locations"
          placeholder="Find a folder or page…"
          value={query}
          disabled={disabled}
          onChange={(event) => searchLocations(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === 'ArrowDown') {
              event.preventDefault()
              const match = normalized
                ? items.find((item) => item.id !== null && matches.some((n) => n.id === item.id))
                : items.find((item) => item.id === focusTarget)
              focus(match?.id ?? null)
            }
          }}
        />
        {query && (
          <button
            type="button"
            className="icon-button"
            aria-label="Clear location search"
            disabled={disabled}
            onClick={() => {
              searchLocations('')
              search.current?.focus()
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>
      <div
        className="location-tree"
        ref={viewport}
        role="tree"
        aria-labelledby={labelId}
        aria-describedby={helpId}
        aria-disabled={disabled || undefined}
        aria-invalid={!valid || undefined}
      >
        {items.map((item, index) => (
          <div
            key={item.id ?? 'root'}
            ref={(element) => {
              if (element) rows.current.set(item.id, element)
              else rows.current.delete(item.id)
            }}
            role="treeitem"
            aria-label={item.title}
            aria-describedby={`${labelId}-path-${item.id ?? 'root'}`}
            aria-level={item.level}
            aria-posinset={item.position}
            aria-setsize={item.size}
            aria-selected={value === item.id}
            aria-expanded={item.childCount ? expanded.has(item.id) : undefined}
            aria-disabled={disabled || undefined}
            tabIndex={!disabled && focusTarget === item.id ? 0 : -1}
            className="location-row"
            style={{ paddingInlineStart: 8 + Math.min(item.level - 1, 6) * 14 }}
            onFocus={(event) => {
              if (event.target === event.currentTarget) setFocused(item.id)
            }}
            onClick={() => {
              if (!disabled) {
                focus(item.id)
                onChange(item.id)
              }
            }}
            onKeyDown={(event) => keyDown(event, item, index)}
          >
            {item.childCount ? (
              <button
                type="button"
                className="location-toggle"
                tabIndex={-1}
                aria-label={`${expanded.has(item.id) ? 'Collapse' : 'Expand'} location ${item.title}`}
                disabled={disabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  event.stopPropagation()
                  toggle(item.id)
                }}
              >
                {expanded.has(item.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
            ) : (
              <span className="location-toggle-spacer" />
            )}
            <span className={`location-icon ${item.kind}`} aria-hidden="true">
              {item.kind === 'project' ? (
                <BookOpen size={17} />
              ) : item.kind === 'folder' ? (
                <Folder size={17} />
              ) : (
                <FileText size={17} />
              )}
            </span>
            <span className="location-title" title={item.path}>
              {item.title}
            </span>
            {node.parent_id === item.id && <span className="location-current">Current</span>}
            <span className="location-check" aria-hidden="true">
              {value === item.id && <Check size={16} />}
            </span>
            <span className="location-path-accessible" id={`${labelId}-path-${item.id ?? 'root'}`}>
              {item.path}
            </span>
          </div>
        ))}
        {normalized && matches.length === 0 && (
          <p className="location-empty" role="status">
            No matching locations. Try another name, or choose project root.
          </p>
        )}
      </div>
      <p className="location-help" id={helpId}>
        Use arrows to browse, Enter or Space to select. Pages and folders can both contain
        documents. This document and its children are excluded.
      </p>
      <div className="location-selection" role="status">
        <span>Move to</span>
        <p>
          {selectedPath}
          {value === null && <span className="location-root-note"> · Project root</span>}
        </p>
      </div>
      {!valid && (
        <p className="location-error" role="alert">
          The selected location is no longer available. Choose another destination.
        </p>
      )}
    </div>
  )
}
