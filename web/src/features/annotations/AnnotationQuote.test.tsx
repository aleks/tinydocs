import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { AnnotationQuote, quotePreview } from './AnnotationQuote'

it('keeps short quotes intact without a redundant toggle', () => {
  render(<AnnotationQuote quote="A short passage." />)
  expect(screen.getByText('A short passage.')).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

it('collapses long quotes and toggles exact full text safely', () => {
  const quote =
    'One two three four five six seven eight nine ten eleven twelve\n  <img src=x onerror=alert(1)> and the final words.'
  render(<AnnotationQuote quote={quote} />)
  const more = screen.getByRole('button', { name: 'More' })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  expect(document.querySelector('q')?.textContent).toBe(
    'One two three four five six seven eight nine ten eleven twelve…',
  )
  fireEvent.click(more)
  expect(document.querySelector('q')?.textContent).toBe(quote)
  expect(screen.getByRole('region', { name: 'Selected text' })).toHaveAttribute('tabindex', '0')
  expect(document.querySelector('img')).toBeNull()
  expect(screen.getByRole('button', { name: 'Less' })).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Less' }))
  expect(document.querySelector('q')?.textContent).not.toContain('final words')
})

it('bounds single long words without splitting emoji surrogate pairs', () => {
  const quote = '😀'.repeat(150)
  expect(Array.from(quotePreview(quote)!)).toHaveLength(121)
  expect(quotePreview(quote)).toBe('😀'.repeat(120) + '…')
})
