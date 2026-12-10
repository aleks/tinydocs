import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { AnnotatedDocument } from './AnnotatedDocument'
import { api } from '../../shared/api'
import type { AnnotatedDocumentData, Annotation } from './types'

vi.mock('../../shared/api', () => ({
  api: {
    document: vi.fn(),
    createAnnotation: vi.fn(),
    updateAnnotation: vi.fn(),
    deleteAnnotation: vi.fn(),
  },
}))
const note: Annotation = {
  id: 1,
  node_id: 5,
  body: 'What input is required?',
  status: 'open',
  quote: 'world',
  prefix: 'Hello ',
  suffix: '.',
  block_index: 0,
  start: 6,
  end: 11,
  anchor_status: 'attached',
  created_version: 1,
  anchor_version: 1,
  version: 1,
  created_at: '2026-12-03T10:00:00Z',
  updated_at: '2026-12-03T10:00:00Z',
}
const doc: AnnotatedDocumentData = {
  id: 5,
  project_id: 2,
  parent_id: null,
  kind: 'page',
  title: 'Example',
  content: '<p>Hello <strong>world</strong>.</p>',
  version: 1,
  updated_at: note.created_at,
  annotations: [note],
  annotation_blocks: [{ index: 0, text: 'Hello world.' }],
}
const onDirty = vi.fn(),
  onBusy = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.document).mockResolvedValue(doc)
})

it('opens safe accessible highlights, edits separately, and resolves without changing the document', async () => {
  vi.mocked(api.updateAnnotation).mockResolvedValue({ ...note, status: 'resolved', version: 2 })
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  const mark = await screen.findByRole('button', { name: 'Read comment: world' })
  fireEvent.keyDown(mark, { key: 'Enter' })
  expect(screen.getByRole('dialog')).toHaveTextContent(note.body)
  fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.updateAnnotation).toHaveBeenCalledWith(note, { status: 'resolved' })
  expect(screen.queryByRole('button', { name: 'Read comment: world' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Annotations' })).toHaveAccessibleDescription(
    '1 annotation available, including resolved and detached notes.',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Annotations' }))
  expect(screen.getByText(/Resolved · Attached/)).toBeInTheDocument()
  expect(screen.getByText(note.body)).toBeInTheDocument()
})

it('retains the popup draft on a version conflict and tracks unsaved changes', async () => {
  vi.mocked(api.updateAnnotation).mockRejectedValue(new Error('Annotation changed'))
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Read comment: world' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit comment' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Comment' }), {
    target: { value: 'My answer' },
  })
  expect(onDirty).toHaveBeenLastCalledWith(true)
  fireEvent.click(screen.getByRole('button', { name: 'Save comment' }))
  await screen.findByRole('alert')
  expect(screen.getByRole('textbox')).toHaveValue('My answer')
  expect(api.updateAnnotation).toHaveBeenCalledTimes(1)
  expect(onBusy).toHaveBeenCalledWith(true)
})

it('shows detached notes on empty pages and treats note bodies as plain text', async () => {
  vi.mocked(api.document).mockResolvedValue({
    ...doc,
    content: '',
    annotation_blocks: [],
    annotations: [
      {
        ...note,
        body: '<img src=x onerror=alert(1)>',
        anchor_status: 'detached',
        block_index: -1,
        start: -1,
        end: -1,
      },
    ],
  })
  render(<AnnotatedDocument node={{ ...doc, content: '' }} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(screen.getByRole('button', { name: 'Annotations' }))
  await screen.findByText(/Detached — passage changed/)
  expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
  expect(document.querySelector('img')).toBeNull()
})

it('does not highlight a mismatched canonical block', async () => {
  vi.mocked(api.document).mockResolvedValue({
    ...doc,
    annotation_blocks: [{ index: 0, text: 'Different text' }],
  })
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(screen.getByRole('button', { name: 'Annotations' }))
  await screen.findByRole('button', { name: 'Go to annotation 1' })
  expect(screen.queryByRole('button', { name: 'Read comment: world' })).not.toBeInTheDocument()
  expect(document.querySelector('[data-annotation-block]')).toBeNull()
})

it('ignores a pending focus refresh after a popup opens, preserving its expected version', async () => {
  let finish!: (value: AnnotatedDocumentData) => void
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  await screen.findByRole('button', { name: 'Read comment: world' })
  vi.mocked(api.document).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  fireEvent.focus(window)
  fireEvent.click(screen.getByRole('button', { name: 'Read comment: world' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit comment' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'My draft' } })
  await act(async () =>
    finish({ ...doc, annotations: [{ ...note, body: 'Other edit', version: 2 }] }),
  )
  vi.mocked(api.updateAnnotation).mockRejectedValueOnce(new Error('Conflict'))
  fireEvent.click(screen.getByRole('button', { name: 'Save comment' }))
  await screen.findByRole('alert')
  expect(api.updateAnnotation).toHaveBeenCalledWith(note, { body: 'My draft' })
})

it('opens a sidebar with all statuses and jumps/focuses the selected passage', async () => {
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  const mark = await screen.findByRole('button', { name: 'Read comment: world' })
  const scroll = vi.fn()
  mark.scrollIntoView = scroll
  const toggle = screen.getByRole('button', { name: 'Annotations' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(toggle)
  expect(screen.getByRole('complementary', { name: 'Document annotations' })).toBeInTheDocument()
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Go to annotation 1' }))
  expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' })
  expect(mark).toHaveFocus()
  expect(mark).toHaveClass('annotation-highlight-current')
  expect(api.updateAnnotation).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Close annotations' }))
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  expect(toggle).toHaveFocus()
  fireEvent.click(toggle)
  fireEvent.click(screen.getByRole('button', { name: 'Go to annotation 1' }))
  expect(scroll).toHaveBeenCalledTimes(2)
})

it('reports unavailable passages instead of scrolling a mismatched canonical block', async () => {
  vi.mocked(api.document).mockResolvedValue({
    ...doc,
    annotation_blocks: [{ index: 0, text: 'Different text' }],
  })
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(screen.getByRole('button', { name: 'Annotations' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Go to annotation 1' }))
  expect(screen.getByRole('status')).toHaveTextContent('The passage is unavailable')
  expect(screen.queryByRole('button', { name: 'Read comment: world' })).not.toBeInTheDocument()
})

it('shows annotation loading failures inside the sidebar instead of an empty or endless loading list', async () => {
  vi.mocked(api.document).mockRejectedValueOnce(new Error('Could not read notes'))
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(screen.getByRole('button', { name: 'Annotations' }))
  const sidebar = screen.getByRole('complementary', { name: 'Document annotations' })
  await screen.findByRole('alert')
  expect(sidebar).toHaveTextContent('Could not read notes')
  expect(sidebar).not.toHaveTextContent('Loading annotations…')
  expect(sidebar).not.toHaveTextContent('No annotations yet')
  expect(
    screen.getByRole('button', { name: 'Annotations' }).querySelector('.annotation-count'),
  ).toHaveTextContent('—')
})

it('distinguishes a loading count from zero and counts resolved/detached notes too', async () => {
  let finish!: (value: AnnotatedDocumentData) => void
  vi.mocked(api.document).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  const toggle = screen.getByRole('button', { name: 'Annotations' })
  expect(toggle.querySelector('.annotation-count')).toHaveTextContent('…')
  expect(toggle).toHaveAccessibleDescription('Loading annotation count.')
  await act(async () => finish({ ...doc, annotations: [] }))
  expect(toggle.querySelector('.annotation-count')).toHaveTextContent('0')
  vi.mocked(api.document).mockResolvedValueOnce({
    ...doc,
    annotations: [
      note,
      { ...note, id: 2, status: 'resolved' },
      { ...note, id: 3, anchor_status: 'detached', start: -1, end: -1, block_index: -1 },
    ],
  })
  fireEvent.focus(window)
  await waitFor(() => expect(toggle.querySelector('.annotation-count')).toHaveTextContent('3'))
  expect(toggle).toHaveAccessibleName('Annotations')
  expect(toggle).toHaveAccessibleDescription(
    '3 annotations available, including resolved and detached notes.',
  )
})

it('updates the count after an accepted deletion', async () => {
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  )
  vi.mocked(api.deleteAnnotation).mockResolvedValue({ ok: true })
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Read comment: world' }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete comment' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(
    screen.getByRole('button', { name: 'Annotations' }).querySelector('.annotation-count'),
  ).toHaveTextContent('0')
})

it('Command+Enter submits edits once through the form and blocks duplicate/repeated pending writes', async () => {
  let finish!: (value: Annotation) => void
  vi.mocked(api.updateAnnotation).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Read comment: world' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit comment' }))
  const input = screen.getByRole('textbox', { name: 'Comment' })
  fireEvent.change(input, { target: { value: 'My shortcut answer' } })
  expect(screen.getByRole('button', { name: 'Save comment' })).toHaveAttribute(
    'aria-keyshortcuts',
    'Meta+Enter',
  )
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true })
  expect(api.updateAnnotation).toHaveBeenCalledWith(note, { body: 'My shortcut answer' })
  expect(input).toBeDisabled()
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true })
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true, repeat: true })
  expect(api.updateAnnotation).toHaveBeenCalledTimes(1)
  await act(async () => finish({ ...note, body: 'My shortcut answer', version: 2 }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Annotations' }).querySelector('.annotation-count'),
  ).toHaveTextContent('1')
})

it('keeps shortcut submission local to the form and ignores plain Enter, composition and extra modifiers', async () => {
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Read comment: world' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit comment' }))
  const input = screen.getByRole('textbox', { name: 'Comment' })
  fireEvent.change(input, { target: { value: 'A draft' } })
  fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Enter', metaKey: true })
  for (const flags of [
    {},
    { metaKey: true, isComposing: true },
    { metaKey: true, keyCode: 229 },
    { metaKey: true, repeat: true },
    { metaKey: true, altKey: true },
    { metaKey: true, shiftKey: true },
    { metaKey: true, ctrlKey: true },
  ]) {
    fireEvent.keyDown(input, { key: 'Enter', ...flags })
  }
  expect(api.updateAnnotation).not.toHaveBeenCalled()
  expect(input).toHaveValue('A draft')
})

it('applies body validation to Command+Enter and retains conflict drafts/counts', async () => {
  vi.mocked(api.updateAnnotation).mockRejectedValueOnce(new Error('Annotation changed'))
  render(<AnnotatedDocument node={doc} onDirty={onDirty} onBusy={onBusy} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Read comment: world' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit comment' }))
  const input = screen.getByRole('textbox', { name: 'Comment' })
  for (const value of ['', '   ', 'x'.repeat(10_001)]) {
    fireEvent.change(input, { target: { value } })
    fireEvent.keyDown(input, { key: 'Enter', metaKey: true })
  }
  expect(api.updateAnnotation).not.toHaveBeenCalled()
  fireEvent.change(input, { target: { value: 'Keep my draft' } })
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true })
  await screen.findByRole('alert')
  expect(input).toHaveValue('Keep my draft')
  expect(api.updateAnnotation).toHaveBeenCalledTimes(1)
  expect(
    screen.getByRole('button', { name: 'Annotations' }).querySelector('.annotation-count'),
  ).toHaveTextContent('1')
})
