import { act, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { selectionActionPosition, useSelectionAction } from './useSelectionAction'

let rectangles: DOMRect[]
const previous = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects')
beforeEach(() => {
  rectangles = [new DOMRect(100, 200, 80, 20)]
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: () => rectangles,
  })
})
afterEach(() => {
  window.getSelection()?.removeAllRanges()
  if (previous) Object.defineProperty(Range.prototype, 'getClientRects', previous)
  else Reflect.deleteProperty(Range.prototype, 'getClientRects')
  vi.restoreAllMocks()
})

function Example() {
  const root = useRef<HTMLDivElement>(null)
  const { action, button } = useSelectionAction(root, true)
  return (
    <>
      <div ref={root}>
        <p data-annotation-block="0">Selected passage.</p>
      </div>
      {action && (
        <button ref={button} style={action.position}>
          Add comment
        </button>
      )}
      <button>Other action</button>
    </>
  )
}
function select() {
  const text = screen.getByText('Selected passage.').firstChild!
  const range = document.createRange()
  range.setStart(text, 0)
  range.setEnd(text, 8)
  window.getSelection()!.removeAllRanges()
  window.getSelection()!.addRange(range)
  fireEvent(document, new Event('selectionchange'))
}

it('places the pill beside text or flips it above near viewport edges', () => {
  expect(selectionActionPosition(new DOMRect(100, 200, 80, 20), 1000, 800)).toEqual({
    left: 188,
    top: 200,
  })
  const position = selectionActionPosition(new DOMRect(270, 440, 40, 20), 320, 480)
  expect(position.left).toBe(176)
  expect(position.top).toBe(398)
})

it('preserves the range when Tab focuses the action, repositions and dismisses', () => {
  render(<Example />)
  select()
  const button = screen.getByRole('button', { name: 'Add comment' })
  expect(button).toHaveStyle({ left: '188px', top: '200px' })
  fireEvent.keyDown(document, { key: 'Tab' })
  expect(button).toHaveFocus()
  act(() => window.getSelection()?.removeAllRanges())
  fireEvent(document, new Event('selectionchange'))
  expect(button).toBeInTheDocument()
  rectangles = [new DOMRect(120, 250, 80, 20)]
  fireEvent.scroll(document)
  expect(button).toHaveStyle({ left: '208px', top: '250px' })
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('button', { name: 'Add comment' })).not.toBeInTheDocument()
})

it('waits for pointer release and hides when the passage is scrolled out of view', () => {
  render(<Example />)
  fireEvent.pointerDown(screen.getByText('Selected passage.'))
  select()
  expect(screen.queryByRole('button', { name: 'Add comment' })).not.toBeInTheDocument()
  fireEvent.pointerUp(document)
  expect(screen.getByRole('button', { name: 'Add comment' })).toBeInTheDocument()
  rectangles = [new DOMRect(100, -100, 80, 20)]
  fireEvent.scroll(document)
  expect(screen.queryByRole('button', { name: 'Add comment' })).not.toBeInTheDocument()
})

it('does not restore a dismissed action after clicking elsewhere or cancelling a pointer gesture', () => {
  render(<Example />)
  select()
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Other action' }))
  fireEvent.pointerUp(document)
  expect(screen.queryByRole('button', { name: 'Add comment' })).not.toBeInTheDocument()
  fireEvent.pointerDown(screen.getByText('Selected passage.'))
  select()
  fireEvent.pointerCancel(document)
  fireEvent.pointerUp(document)
  expect(screen.queryByRole('button', { name: 'Add comment' })).not.toBeInTheDocument()
})
