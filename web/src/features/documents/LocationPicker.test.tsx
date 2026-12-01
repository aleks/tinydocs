import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState, type ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { LocationPicker } from './LocationPicker'
import type { DocNode, Workspace } from '../../shared/types'
import { DocumentDialog } from './Dialogs'
import { api } from '../../shared/api'

const make = (
  id: number,
  title: string,
  parent_id: number | null,
  kind: 'page' | 'folder' = 'folder',
  project_id = 1,
): DocNode => ({
  id,
  title,
  parent_id,
  kind,
  project_id,
  content: kind === 'page' ? '<p>Preserve this content</p>' : '',
  version: 7,
  updated_at: '',
})
const project = { id: 1, name: 'Engineering' }
const moving = make(10, 'Draft', 2, 'page')
const nodes = [
  make(1, 'Guides', null),
  make(2, 'Onboarding', 1),
  make(3, 'Getting started', 2, 'page'),
  make(4, 'Advanced', 3),
  make(5, 'Reference', 4, 'page'),
  moving,
  make(11, 'Excluded child', 10, 'page'),
  make(12, 'Excluded descendant', 11),
  make(20, 'Archive', null),
  make(21, 'Reference', 20, 'page'),
  make(30, 'Root page', null, 'page'),
  make(31, 'Inner folder', 30),
  make(32, 'Reference', 31, 'page'),
  make(99, 'Other project', null, 'folder', 2),
]
const defaults = { nodes, node: moving, project, value: moving.parent_id }
const tree = () => within(screen.getByRole('tree', { name: 'Location' }))
const row = (name: string) => tree().getByRole('treeitem', { name })
const expand = (name: string) =>
  fireEvent.click(tree().getByRole('button', { name: `Expand location ${name}` }))

function renderPicker(overrides: Partial<ComponentProps<typeof LocationPicker>> = {}) {
  const props = { ...defaults, ...overrides },
    changed = vi.fn(),
    submitted = vi.fn()
  function Harness() {
    const [value, setValue] = useState(props.value)
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submitted()
        }}
      >
        <LocationPicker
          {...props}
          value={value}
          onChange={(next) => {
            changed(next)
            setValue(next)
          }}
        />
      </form>
    )
  }
  return { ...render(<Harness />), changed, submitted }
}

describe('location tree browser', () => {
  it('reveals the current parent path, keeps other branches closed and excludes invalid destinations', () => {
    renderPicker()
    expect(row('Project root')).toHaveAttribute('aria-expanded', 'true')
    expect(row('Guides')).toHaveAttribute('aria-expanded', 'true')
    expect(row('Onboarding')).toHaveAttribute('aria-selected', 'true')
    expect(row('Onboarding')).toHaveAttribute('aria-level', '3')
    expect(row('Archive')).toHaveAttribute('aria-expanded', 'false')
    expect(row('Getting started')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('status')).toHaveTextContent('Engineering / Guides / Onboarding')
    for (const name of ['Draft', 'Excluded child', 'Excluded descendant', 'Other project'])
      expect(tree().queryByRole('treeitem', { name })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search locations' }), {
      target: { value: 'Excluded' },
    })
    expect(screen.getByText(/No matching locations/)).toBeVisible()
  })

  it('separates expanding branches from selecting a full destination', () => {
    const { changed } = renderPicker()
    expand('Getting started')
    expand('Advanced')
    expect(changed).not.toHaveBeenCalled()
    expect(row('Onboarding')).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(row('Reference'))
    expect(changed).toHaveBeenLastCalledWith(5)
    expect(row('Reference')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Engineering / Guides / Onboarding / Getting started / Advanced / Reference',
    )
  })

  it('allows pages, folders and project root as destinations', () => {
    const { changed } = renderPicker()
    fireEvent.click(row('Root page'))
    expect(changed).toHaveBeenLastCalledWith(30)
    expand('Root page')
    fireEvent.click(row('Inner folder'))
    expect(changed).toHaveBeenLastCalledWith(31)
    fireEvent.click(row('Project root'))
    expect(changed).toHaveBeenLastCalledWith(null)
    expect(screen.getByRole('status')).toHaveTextContent('Engineering · Project root')
  })

  it('searches names and paths, reveals matches and disambiguates duplicate titles', () => {
    const { changed } = renderPicker()
    const search = screen.getByRole('textbox', { name: 'Search locations' })
    fireEvent.change(search, { target: { value: 'reference' } })
    const references = tree().getAllByRole('treeitem', { name: 'Reference' })
    expect(references).toHaveLength(3)
    const archive = tree().getByRole('treeitem', {
      name: 'Reference',
      description: 'Engineering / Archive / Reference',
    })
    fireEvent.click(archive)
    expect(changed).toHaveBeenLastCalledWith(21)
    expect(screen.getByRole('status')).toHaveTextContent('Engineering / Archive / Reference')
    fireEvent.change(search, { target: { value: 'root page / inner' } })
    expect(row('Inner folder')).toBeVisible()
    expect(tree().queryByRole('treeitem', { name: 'Archive' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear location search' }))
    expect(search).toHaveFocus()
    expect(
      tree().getByRole('treeitem', {
        name: 'Reference',
        description: 'Engineering / Archive / Reference',
      }),
    ).toHaveAttribute('aria-selected', 'true')
  })

  it('supports roving focus, arrows, Home/End and explicit keyboard selection without submitting', () => {
    const { changed, submitted } = renderPicker()
    expect(row('Onboarding')).toHaveAttribute('tabindex', '0')
    expect(
      tree()
        .getAllByRole('treeitem')
        .filter((item) => item.tabIndex === 0),
    ).toHaveLength(1)
    fireEvent.keyDown(row('Onboarding'), { key: 'ArrowDown' })
    expect(row('Getting started')).toHaveFocus()
    fireEvent.keyDown(row('Getting started'), { key: 'ArrowRight' })
    expect(row('Getting started')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(row('Getting started'), { key: 'ArrowRight' })
    expect(row('Advanced')).toHaveFocus()
    fireEvent.keyDown(row('Advanced'), { key: 'ArrowRight' })
    fireEvent.keyDown(row('Advanced'), { key: 'ArrowDown' })
    expect(row('Reference')).toHaveFocus()
    expect(changed).not.toHaveBeenCalled()
    fireEvent.keyDown(row('Reference'), { key: 'Enter' })
    expect(changed).toHaveBeenLastCalledWith(5)
    fireEvent.keyDown(row('Reference'), { key: 'ArrowLeft' })
    expect(row('Advanced')).toHaveFocus()
    fireEvent.keyDown(row('Advanced'), { key: 'ArrowLeft' })
    expect(row('Advanced')).toHaveAttribute('aria-expanded', 'false')
    fireEvent.keyDown(row('Advanced'), { key: 'Home' })
    expect(row('Project root')).toHaveFocus()
    fireEvent.keyDown(row('Project root'), { key: 'End' })
    expect(row('Root page')).toHaveFocus()
    fireEvent.keyDown(row('Root page'), { key: 'Home' })
    fireEvent.keyDown(row('Project root'), { key: ' ' })
    expect(changed).toHaveBeenLastCalledWith(null)
    expect(submitted).not.toHaveBeenCalled()
  })

  it('moves from search to the first match without selecting or submitting on Enter', () => {
    const { changed, submitted } = renderPicker()
    const search = screen.getByRole('textbox', { name: 'Search locations' })
    fireEvent.change(search, { target: { value: 'Reference' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(tree().getAllByRole('treeitem', { name: 'Reference' })[0]).toHaveFocus()
    expect(changed).not.toHaveBeenCalled()
    expect(submitted).not.toHaveBeenCalled()
  })

  it('disables selection, search and expansion during a pending save', () => {
    const { changed } = renderPicker({ disabled: true })
    expect(screen.getByRole('textbox', { name: 'Search locations' })).toBeDisabled()
    expect(
      tree()
        .getAllByRole('treeitem')
        .every((item) => item.tabIndex === -1),
    ).toBe(true)
    expect(tree().getByRole('button', { name: 'Expand location Archive' })).toBeDisabled()
    fireEvent.click(row('Project root'))
    fireEvent.keyDown(row('Onboarding'), { key: ' ' })
    expect(changed).not.toHaveBeenCalled()
  })

  it('still offers project root when no other valid destinations exist', () => {
    renderPicker({ nodes: [moving, nodes[6], nodes[7]], value: null })
    expect(tree().getAllByRole('treeitem')).toHaveLength(1)
    expect(row('Project root')).toHaveAttribute('aria-selected', 'true')
    expect(row('Project root')).not.toHaveAttribute('aria-expanded')
  })
})

describe('organize dialog integration', () => {
  const data: Workspace = { projects: [project, { id: 2, name: 'Other' }], nodes }
  const dialog = { type: 'organize', node: moving } as const

  it('saves the chosen location without changing content or bypassing the expected version', async () => {
    const saved = { ...moving, parent_id: 30, version: 8 }
    const update = vi.spyOn(api, 'updateNode').mockResolvedValue(saved)
    const accepted = vi.fn(),
      close = vi.fn()
    render(<DocumentDialog dialog={dialog} data={data} accepted={accepted} close={close} />)
    fireEvent.click(row('Root page'))
    expect(update).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByRole('button', { name: 'Saving…' })
    expect(update).toHaveBeenCalledWith({ ...moving, parent_id: 30 })
    // Let the accepted write settle without a second request.
    await vi.waitFor(() => expect(accepted).toHaveBeenCalledWith(saved))
    expect(close).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
  })

  it('preserves title and location after a save conflict and never retries automatically', async () => {
    const update = vi.spyOn(api, 'updateNode').mockRejectedValue(new Error('This document changed'))
    const close = vi.fn(),
      accepted = vi.fn()
    render(<DocumentDialog dialog={dialog} data={data} accepted={accepted} close={close} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
      target: { value: 'My renamed draft' },
    })
    fireEvent.click(row('Root page'))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This document changed')
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('My renamed draft')
    expect(row('Root page')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Engineering / Root page')
    expect(update).toHaveBeenCalledOnce()
    expect(close).not.toHaveBeenCalled()
    expect(accepted).not.toHaveBeenCalled()
  })

  it('blocks saving when a selected destination disappears during a workspace refresh', () => {
    const update = vi.spyOn(api, 'updateNode')
    const mounted = render(
      <DocumentDialog dialog={dialog} data={data} accepted={vi.fn()} close={vi.fn()} />,
    )
    fireEvent.click(row('Root page'))
    mounted.rerender(
      <DocumentDialog
        dialog={dialog}
        data={{ ...data, nodes: nodes.filter((n) => n.id !== 30) }}
        accepted={vi.fn()}
        close={vi.fn()}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('selected location is no longer available')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(update).not.toHaveBeenCalled()
    fireEvent.click(row('Project root'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  })
})
