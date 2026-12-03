import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { Check } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, productId, setProductCategory, setProductPrice } from '../../lib/db'
import { CATEGORIES, type CategoryId } from '../../lib/categories'
import { Sheet, inputClass } from '../../components/ui'
import { num, parseAmount } from '../overview/costs'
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

/**
 * Popup für ein Produkt (Produktauswahl und Einkaufsliste, jeweils per langem Drücken): Preis pro Stück und Kategorie.
 * Der Preis wird beim Schließen gespeichert; in der Liste selbst steht er bewusst nicht, nur in der Summe oben.
 */
export function ProductSheet({ name, category: current, onClose }: { name: string; category: CategoryId; onClose: () => void }) {
  // Das Loslassen nach dem langen Drücken darf nicht schon eine Kategorie wählen
  const [openedAt] = useState(Date.now)
  const product = useLiveQuery(() => db.products.get(productId(name)), [name], null)
  const [price, setPrice] = useState<string | null>(null)
  const shown = price ?? (product?.price != null ? num(product.price) : '')
  const parsed = parseAmount(shown)
  const valid = shown.trim() === '' || (Number.isFinite(parsed) && parsed >= 0)

  const savePrice = async () => {
    if (price === null || !valid) return
    const next = price.trim() === '' ? undefined : Math.round(parsed * 100) / 100
    if (next !== product?.price) await setProductPrice(name, next)
  }
  const close = async () => {
    await savePrice()
    onClose()
  }
  const pick = async (category: CategoryId) => {
    if (Date.now() - openedAt < 400) return
    await savePrice()
    if (category !== current) {
      await setProductCategory(name, category)
      toast(`„${name}“ jetzt unter ${CATEGORIES.find((c) => c.id === category)?.label}`)
    }
    onClose()
  }
  return (
    <Sheet open onClose={close} title={name}>
      <div className="pt-1 pb-2">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void close()
          }}
          className="mb-5"
        >
          <label htmlFor="product-price" className="mb-1.5 block text-sm text-muted">
            Preis pro Stück
          </label>
          <div className="relative">
            <input
              id="product-price"
              value={shown}
              onChange={(e) => setPrice(e.target.value)}
              onBlur={() => void savePrice()}
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              placeholder="z. B. 1,29"
              aria-invalid={!valid}
              className={inputClass}
            />
            <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[15px] text-muted">€</span>
          </div>
          {!valid && <p className="mt-1.5 text-sm text-warn">Bitte eine Zahl eingeben, z. B. 1,29</p>}
        </form>
        <p className="mb-3 text-sm text-muted">Kategorie</p>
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
