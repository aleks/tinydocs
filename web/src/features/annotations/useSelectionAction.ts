import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { selectedPassage } from './anchors'
import type { AnnotationSelection } from './types'

export function selectionActionPosition(rect: DOMRect, width: number, height: number) {
  const beside = rect.right + 8 + 132 <= width - 12
  const left = beside ? rect.right + 8 : rect.right - 132
  const top = beside
    ? rect.top
    : rect.bottom + 8 + 34 <= height - 12
      ? rect.bottom + 8
      : rect.top - 42
  return {
    left: Math.max(12, Math.min(left, width - 144)),
    top: Math.max(12, Math.min(top, height - 46)),
  }
}

interface SelectionAction {
  passage: AnnotationSelection
  rect: DOMRect
  position: { left: number; top: number }
}

// Keep a range snapshot while the pill gains keyboard focus. Never reconstruct
// an anchor from the pill's text or a selection collapsed by a pointer click.
export function useSelectionAction(root: RefObject<HTMLElement | null>, enabled: boolean) {
  const [action, setAction] = useState<SelectionAction>()
  const button = useRef<HTMLButtonElement>(null)
  const dismiss = useCallback(() => setAction(undefined), [])

  useEffect(() => {
    if (!enabled) return
    let current: { passage: AnnotationSelection; range: Range; backwards: boolean } | undefined
    let dragging = false
    const position = () => {
      if (!current || !root.current?.contains(current.range.commonAncestorContainer)) {
        setAction(undefined)
        return
      }
      const rects = Array.from(current.range.getClientRects()).filter(
        (rect) =>
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 12 &&
          rect.top < window.innerHeight - 12 &&
          rect.right > 12 &&
          rect.left < window.innerWidth - 12,
      )
      const rect = current.backwards ? rects[0] : rects.at(-1)
      setAction(
        rect
          ? {
              passage: current.passage,
              rect,
              position: selectionActionPosition(rect, window.innerWidth, window.innerHeight),
            }
          : undefined,
      )
    }
    const change = () => {
      if (dragging || document.activeElement === button.current) return
      const passage = root.current ? selectedPassage(root.current) : undefined
      const selection = window.getSelection()
      if (!passage || !selection) {
        current = undefined
        setAction(undefined)
        return
      }
      const range = selection.getRangeAt(0).cloneRange()
      current = {
        passage,
        range,
        backwards:
          selection.focusNode === range.startContainer &&
          selection.focusOffset === range.startOffset,
      }
      position()
    }
    const pointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && button.current?.contains(event.target)) return
      current = undefined
      setAction(undefined)
      dragging = event.target instanceof Node && !!root.current?.contains(event.target)
    }
    const pointerUp = () => {
      const selectedHere = dragging
      dragging = false
      if (selectedHere) change()
    }
    const pointerCancel = () => {
      dragging = false
      current = undefined
      setAction(undefined)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        current = undefined
        setAction(undefined)
        if (root.current && selectedPassage(root.current)) window.getSelection()?.removeAllRanges()
      } else if (
        event.key === 'Tab' &&
        !event.shiftKey &&
        current &&
        button.current &&
        document.activeElement !== button.current
      ) {
        event.preventDefault()
        button.current.focus({ preventScroll: true })
      }
    }
    const focus = (event: FocusEvent) => {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target) &&
        !button.current?.contains(event.target)
      ) {
        current = undefined
        setAction(undefined)
      }
    }
    document.addEventListener('selectionchange', change)
    document.addEventListener('pointerdown', pointerDown)
    document.addEventListener('pointerup', pointerUp)
    document.addEventListener('pointercancel', pointerCancel)
    document.addEventListener('keydown', key)
    document.addEventListener('focusin', focus)
    document.addEventListener('scroll', position, true)
    window.addEventListener('resize', position)
    return () => {
      document.removeEventListener('selectionchange', change)
      document.removeEventListener('pointerdown', pointerDown)
      document.removeEventListener('pointerup', pointerUp)
      document.removeEventListener('pointercancel', pointerCancel)
      document.removeEventListener('keydown', key)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('scroll', position, true)
      window.removeEventListener('resize', position)
      setAction(undefined)
    }
  }, [enabled, root])
  return { action: enabled ? action : undefined, button, dismiss }
}
