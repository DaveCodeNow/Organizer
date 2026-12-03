import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { Check } from 'lucide-react'
import { setProductCategory } from '../../lib/db'
import { CATEGORIES, type CategoryId } from '../../lib/categories'
import { Sheet } from '../../components/ui'
import { toast } from '../../components/Toast'

/** Erkennt langes Drücken (Touch und Maus); Rechtsklick zählt am Rechner ebenfalls. Bewegt sich der Finger, wird gescrollt statt gedrückt. */
export function useLongPress(onLongPress: () => void, ms = 500) {
  const timer = useRef<number | undefined>(undefined)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const cancel = () => {
    clearTimeout(timer.current)
    start.current = null
  }
  const fire = () => {
    cancel()
    if (fired.current) return
    fired.current = true
    navigator.vibrate?.(15)
    onLongPress()
  }
  return {
    handlers: {
      onPointerDown: (e: PointerEvent) => {
        fired.current = false
        start.current = { x: e.clientX, y: e.clientY }
        timer.current = window.setTimeout(fire, ms)
      },
      onPointerMove: (e: PointerEvent) => {
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel()
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      // Android löst bei langem Drücken zusätzlich das Kontextmenü aus, am Rechner der Rechtsklick
      onContextMenu: (e: MouseEvent) => {
        e.preventDefault()
        fire()
      },
    },
    /** Der Klick nach einem langen Drücken soll nicht zusätzlich abhaken */
    consumed: () => {
      const was = fired.current
      fired.current = false
      return was
    },
  }
}

/** Popup zum Ändern der Kategorie eines Produkts (Produktauswahl und Einkaufsliste, jeweils per langem Drücken). */
export function CategorySheet({ name, category: current, onClose }: { name: string; category: CategoryId; onClose: () => void }) {
  // Das Loslassen nach dem langen Drücken darf nicht schon eine Kategorie wählen
  const [openedAt] = useState(Date.now)
  const pick = async (category: CategoryId) => {
    if (Date.now() - openedAt < 400) return
    if (category !== current) {
      await setProductCategory(name, category)
      toast(`„${name}“ jetzt unter ${CATEGORIES.find((c) => c.id === category)?.label}`)
    }
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={name}>
      <div className="pt-1 pb-2">
        <p className="mb-3 text-sm text-muted">In welcher Kategorie soll das Produkt stehen?</p>
        <ul className="space-y-1">
          {CATEGORIES.map((c) => {
            const active = c.id === current
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => pick(c.id)}
                  aria-pressed={active}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-full px-4 text-left text-[15px] transition ${active ? 'bg-brand-soft font-medium' : 'hover:bg-bg'}`}
                >
                  <c.icon size={18} className={active ? 'text-brand' : 'text-muted'} />
                  <span className="flex-1">{c.label}</span>
                  {active && <Check size={18} className="text-brand" />}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </Sheet>
  )
}
