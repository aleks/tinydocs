import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Modal } from './Modal'

it('focuses, traps focus, and restores focus when closed', () => {
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  const close = vi.fn()
  const { unmount } = render(
    <Modal className="modal" labelledBy="title" saving={false} changed={false} close={close}>
      {() => (
        <>
          <h2 id="title">Editor</h2>
          <input aria-label="Name" />
          <button>Cancel</button>
        </>
      )}
    </Modal>,
  )
  expect(screen.getByLabelText('Name')).toHaveFocus()
  screen.getByText('Cancel').focus()
  fireEvent.keyDown(document, { key: 'Tab' })
  expect(screen.getByLabelText('Name')).toHaveFocus()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(close).toHaveBeenCalledOnce()
  unmount()
  expect(trigger).toHaveFocus()
  trigger.remove()
})
it('cannot dismiss while a write is pending', () => {
  const close = vi.fn()
  render(
    <Modal className="modal" labelledBy="title" saving={true} changed={false} close={close}>
      {() => <h2 id="title">Saving</h2>}
    </Modal>,
  )
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(close).not.toHaveBeenCalled()
})
