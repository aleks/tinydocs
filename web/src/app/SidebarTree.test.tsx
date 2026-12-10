import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { DocNode, Workspace } from '../shared/types'
import { SidebarTree } from './SidebarTree'
import { TREE_EXPANSION_KEY } from './useTreeExpansion'

const node = (id: number, title: string, parent_id: number | null = null): DocNode => ({
  id,
  title,
  parent_id,
  project_id: 1,
  kind: 'page',
  content: '',
  version: 1,
  updated_at: '',
  position: id - 1,
})
const data: Workspace = {
  projects: [
    { id: 1, name: 'Project', tree_version: 5 },
    { id: 2, name: 'Other' },
  ],
  nodes: [node(1, 'Zulu'), node(2, 'Alpha'), node(3, 'Child', 1)],
}
beforeEach(() => localStorage.setItem(TREE_EXPANSION_KEY, JSON.stringify(['project:1', 'node:1'])))
function setup() {
  const moveNode = vi.fn().mockResolvedValue(true),
    openDialog = vi.fn()
  render(
    <SidebarTree
      data={data}
      view={{ type: 'home' }}
      navigate={vi.fn()}
      moveNode={moveNode}
      openDialog={openDialog}
    />,
  )
  const link = (name: string) => screen.getByRole('link', { name })
  const row = (name: string) => link(name).parentElement!
  const transfer = { effectAllowed: '', dropEffect: '', setData: vi.fn() }
  return { moveNode, openDialog, link, row, transfer }
}
it('ignores external/cancelled drags and prevents self/descendant/cross-project drops', () => {
  const { moveNode, link, row, transfer } = setup()
  fireEvent.dragOver(row('Alpha'), { dataTransfer: transfer, clientY: 10 })
  fireEvent.drop(row('Alpha'), { dataTransfer: transfer })
  expect(moveNode).not.toHaveBeenCalled()
  fireEvent.dragStart(link('Zulu'), { dataTransfer: transfer })
  for (const name of ['Zulu', 'Child', 'Other']) {
    fireEvent.dragOver(row(name), { dataTransfer: transfer, clientY: 10 })
    fireEvent.drop(row(name), { dataTransfer: transfer })
    expect(moveNode).not.toHaveBeenCalled()
    fireEvent.dragStart(link('Zulu'), { dataTransfer: transfer })
  }
  fireEvent.dragEnd(window)
  fireEvent.dragOver(row('Alpha'), { dataTransfer: transfer, clientY: 10 })
  fireEvent.drop(row('Alpha'), { dataTransfer: transfer })
  expect(moveNode).not.toHaveBeenCalled()
})
it('creates child folders from keyboard menus and preserves exact parent IDs', () => {
  const { link, openDialog } = setup()
  link('Zulu').focus()
  fireEvent.keyDown(link('Zulu'), { key: 'F10', shiftKey: true })
  expect(screen.getByRole('menuitem', { name: 'New page inside' })).toHaveFocus()
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'End' })
  expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus()
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  expect(link('Zulu')).toHaveFocus()
  fireEvent.contextMenu(link('Zulu'))
  fireEvent.click(screen.getByRole('menuitem', { name: 'New folder inside' }))
  expect(openDialog).toHaveBeenCalledWith({
    type: 'create',
    projectId: 1,
    parentId: 1,
    kind: 'folder',
  })
})
it('orders by position instead of title and offers non-drag sibling moves', async () => {
  const { link, moveNode } = setup()
  fireEvent.contextMenu(link('Alpha'))
  expect(screen.getByRole('menuitem', { name: 'Move down' })).toBeDisabled()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move up' }))
  await waitFor(() =>
    expect(moveNode).toHaveBeenCalledWith(data.nodes[1], { placement: 'before', target_id: 1 }),
  )
})
