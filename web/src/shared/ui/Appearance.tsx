import { useEffect, useRef, useState } from 'react'
import { Check, Moon, Sun } from 'lucide-react'

const accents = [
  { id: 'sage', label: 'Sage', color: '#3c6957' },
  { id: 'slate', label: 'Slate', color: '#526c80' },
  { id: 'lavender', label: 'Lavender', color: '#786388' },
  { id: 'clay', label: 'Clay', color: '#916956' },
  { id: 'sand', label: 'Sand', color: '#85713e' },
] as const

export function Appearance() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme || 'light')
  const [accent, setAccent] = useState(document.documentElement.dataset.accent || 'sage')
  const [open, setOpen] = useState(false)
  const picker = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    picker.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
    const outside = (e: PointerEvent) => {
      if (!picker.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const store = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* private browsing */
    }
  }
  return (
    <div className="appearance-controls">
      <div
        className="accent-picker"
        ref={picker}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false)
        }}
      >
        <button
          className="icon-button"
          ref={trigger}
          aria-label="Choose accent color"
          title="Choose accent color"
          aria-expanded={open}
          aria-controls="accent-options"
          onClick={() => setOpen(!open)}
        >
          <span className="accent-current" />
        </button>
        {open && (
          <div
            className="accent-popover"
            id="accent-options"
            role="group"
            aria-label="Accent colors"
          >
            <span className="accent-heading">Accent color</span>
            <div className="accent-swatches">
              {accents.map((a) => (
                <button
                  key={a.id}
                  className="accent-swatch"
                  aria-label={a.label}
                  aria-pressed={accent === a.id}
                  onClick={() => {
                    setAccent(a.id)
                    document.documentElement.dataset.accent = a.id
                    store('accent', a.id)
                    setOpen(false)
                    trigger.current?.focus()
                  }}
                >
                  <span style={{ background: a.color }}>
                    {accent === a.id && <Check size={13} />}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <button
        className="icon-button"
        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        title="Toggle dark mode"
        onClick={() => {
          const next = theme === 'dark' ? 'light' : 'dark'
          setTheme(next)
          document.documentElement.dataset.theme = next
          store('theme', next)
        }}
      >
        {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      </button>
    </div>
  )
}
