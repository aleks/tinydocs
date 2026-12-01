import { fireEvent, render, screen, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { DocNode, Workspace } from '../shared/types'
import { AppShell } from './AppShell'
import { TREE_EXPANSION_KEY } from './useTreeExpansion'

const makeNode = (id: number, title: string, parent_id: number | null): DocNode => ({
  id,
  title,
  parent_id,
  project_id: 1,
  kind: 'page',
  content: '',
  version: 1,
  updated_at: '',
})
const data: Workspace = {
  projects: [
    { id: 1, name: 'Engineering' },
    { id: 2, name: 'Product' },
  ],
  nodes: [
    makeNode(1, 'Guides', null),
    makeNode(2, 'Getting started', 1),
    makeNode(3, 'Installation', 2),
    makeNode(4, 'Decisions', null),
    makeNode(5, 'ADR 001', 4),
  ],
}
const props = {
  data,
  view: { type: 'home' } as const,
  navigate: vi.fn(),
  newProject: vi.fn(),
  query: '',
  setQuery: vi.fn(),
  loading: false,
  error: '',
  refresh: vi.fn(),
  children: 'Page content',
}
const nav = () => within(screen.getByRole('navigation', { name: 'Main navigation' }))
function toggle(name: string) {
  fireEvent.click(nav().getByRole('button', { name }))
}

describe('sidebar expansion preferences', () => {
  it('starts all project, folder and page branches collapsed, even on a deep link', () => {
    render(<AppShell {...props} view={{ type: 'node', id: 3 }} />)
    expect(nav().getByRole('button', { name: 'Expand project Engineering' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(nav().queryByRole('link', { name: 'Guides' })).not.toBeInTheDocument()
    toggle('Expand project Engineering')
    expect(nav().getByRole('button', { name: 'Expand Guides' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(nav().queryByRole('link', { name: 'Getting started' })).not.toBeInTheDocument()
    toggle('Expand Guides')
    expect(nav().getByRole('button', { name: 'Expand Getting started' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(nav().queryByRole('link', { name: 'Installation' })).not.toBeInTheDocument()
  })

  it('preserves nested choices when ancestors unmount and after remounting the shell', () => {
    const mounted = render(
      <StrictMode>
        <AppShell {...props} />
      </StrictMode>,
    )
    toggle('Expand project Engineering')
    toggle('Expand Guides')
    toggle('Expand Getting started')
    toggle('Collapse project Engineering')
    expect(JSON.parse(localStorage.getItem(TREE_EXPANSION_KEY)!)).toEqual(['node:1', 'node:2'])
    toggle('Expand project Engineering')
    expect(nav().getByRole('link', { name: 'Installation' })).toBeVisible()
    toggle('Collapse Guides')
    mounted.unmount()
    render(<AppShell {...props} />)
    expect(nav().getByRole('button', { name: 'Collapse project Engineering' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(nav().getByRole('button', { name: 'Expand Guides' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    toggle('Expand Guides')
    expect(nav().getByRole('link', { name: 'Installation' })).toBeVisible()
    expect(nav().getByRole('button', { name: 'Expand Decisions' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('loads preferences before asynchronously loaded workspace data without pruning them', () => {
    localStorage.setItem(TREE_EXPANSION_KEY, JSON.stringify(['project:1', 'node:1']))
    const mounted = render(<AppShell {...props} data={{ projects: [], nodes: [] }} loading />)
    mounted.rerender(<AppShell {...props} />)
    expect(nav().getByRole('link', { name: 'Getting started' })).toBeVisible()
    expect(nav().queryByRole('link', { name: 'Installation' })).not.toBeInTheDocument()
  })

  it('keeps expansion separate from navigation and view changes', () => {
    const navigate = vi.fn()
    const mounted = render(<AppShell {...props} navigate={navigate} />)
    fireEvent.click(nav().getByRole('link', { name: 'Engineering' }))
    expect(navigate).toHaveBeenCalledWith({ type: 'project', id: 1 })
    expect(nav().queryByRole('link', { name: 'Guides' })).not.toBeInTheDocument()
    toggle('Expand project Engineering')
    mounted.rerender(<AppShell {...props} view={{ type: 'node', id: 3 }} />)
    expect(nav().getByRole('button', { name: 'Expand Guides' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(nav().getByRole('button', { name: 'Collapse project Engineering' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it.each(['broken JSON', 'null', '{}', 'true', '42'])(
    'handles malformed stored state: %s',
    (stored) => {
      localStorage.setItem(TREE_EXPANSION_KEY, stored)
      render(<AppShell {...props} />)
      expect(nav().getByRole('button', { name: 'Expand project Engineering' })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
      toggle('Expand project Engineering')
      expect(nav().getByRole('link', { name: 'Guides' })).toBeVisible()
    },
  )

  it('ignores invalid entries and keeps project and document IDs distinct', () => {
    localStorage.setItem(
      TREE_EXPANSION_KEY,
      JSON.stringify([
        'project:1',
        'node:1',
        'node:2',
        null,
        2,
        {},
        'node:-1',
        'project:0',
        'node:9007199254740992',
        'other:3',
      ]),
    )
    render(<AppShell {...props} />)
    expect(nav().getByRole('link', { name: 'Installation' })).toBeVisible()
    expect(JSON.parse(localStorage.getItem(TREE_EXPANSION_KEY)!)).toEqual([
      'node:1',
      'node:2',
      'project:1',
    ])
    toggle('Collapse project Engineering')
    toggle('Expand project Engineering')
    expect(nav().getByRole('link', { name: 'Installation' })).toBeVisible()
  })

  it('still works when storage reads and writes are blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Storage disabled')
      },
      setItem: () => {
        throw new Error('Storage disabled')
      },
    })
    render(<AppShell {...props} />)
    toggle('Expand project Engineering')
    toggle('Expand Guides')
    toggle('Expand Getting started')
    expect(nav().getByRole('link', { name: 'Installation' })).toBeVisible()
    toggle('Collapse Guides')
    toggle('Expand Guides')
    expect(nav().getByRole('link', { name: 'Installation' })).toBeVisible()
  })
})
