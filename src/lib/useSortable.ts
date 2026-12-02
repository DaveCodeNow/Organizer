import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'

/*
 * Umsortieren per langem Drücken und Ziehen, ohne Bibliothek und ohne sichtbare Griffe.
 * Lang drücken (LONG_PRESS ms, ohne zu wischen) hebt das Element an; beim Ziehen rutschen die anderen live
 * zur Seite, beim Loslassen landet es genau in der Lücke. Kurzes Tippen und Scrollen funktionieren wie gewohnt.
 */

const LONG_PRESS = 350
/** Bewegung vor Ablauf des langen Drückens = Scrollen, kein Ziehen */
const SLOP = 8
const EDGE = 72

// Während gezogen wird, darf der Finger die Seite nicht scrollen. Muss ein nicht-passiver Listener sein,
// der schon vor dem Berühren hängt (iOS), daher einmal global.
let activeDrags = 0
if (typeof window !== 'undefined') {
  window.addEventListener(
    'touchmove',
    (e) => {
      if (activeDrags > 0) e.preventDefault()
    },
    { passive: false },
  )
}

const sameOrder = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))

interface Drag<K> {
  key: K
  keys: K[]
  /** Ausgangslage aller Elemente in Dokument-Koordinaten (top, height) */
  rects: { top: number; height: number }[]
  index: number
  gap: number
  startY: number
  startScroll: number
  y: number
  target: number
  frame: number
}

/**
 * `keys` in der aktuellen Reihenfolge; `onReorder` bekommt die neue Reihenfolge und speichert sie.
 * Gerendert wird nach `order` – bis die gespeicherte Reihenfolge zurückkommt, hält der Hook sie fest (kein Zurückspringen).
 * `background`: Fläche des gezogenen Elements, damit es die darunterliegenden verdeckt.
 */
export function useSortable<K extends string>(keys: K[], onReorder: (keys: K[]) => void, background = 'var(--color-surface)') {
  const [override, setOverride] = useState<K[] | null>(null)
  const order = override && sameSet(override, keys) ? override : keys
  useEffect(() => {
    // Gespeichert (oder Liste hat sich anders geändert) → wieder den Daten folgen
    if (override && (sameOrder(override, keys) || !sameSet(override, keys))) setOverride(null)
  }, [keys, override])

  const els = useRef(new Map<K, HTMLElement>())
  const drag = useRef<Drag<K> | null>(null)
  const suppressClick = useRef(false)
  const [dragging, setDragging] = useState<K | null>(null)

  const style = (k: K, s: Partial<CSSStyleDeclaration>) => {
    const el = els.current.get(k)
    if (el) Object.assign(el.style, s)
  }

  /** Verschiebungen aus der aktuellen Fingerposition berechnen und anwenden */
  const layout = () => {
    const d = drag.current
    if (!d) return
    const dy0 = d.y - d.startY + (window.scrollY - d.startScroll)
    const first = d.rects[0]
    const last = d.rects[d.rects.length - 1]
    const own = d.rects[d.index]
    // Nicht über den Anfang oder das Ende der Liste hinaus
    const dy = Math.min(Math.max(dy0, first.top - own.top), last.top + last.height - (own.top + own.height))
    const center = own.top + own.height / 2 + dy
    const shift = own.height + d.gap
    let target = d.index
    d.keys.forEach((k, i) => {
      if (i === d.index) return
      const r = d.rects[i]
      const mid = r.top + r.height / 2
      let t = 0
      if (i > d.index && mid < center) {
        t = -shift
        target++
      } else if (i < d.index && mid > center) {
        t = shift
        target--
      }
      style(k, { transform: t ? `translateY(${t}px)` : '' })
    })
    d.target = target
    style(d.key, { transform: `translateY(${dy}px) scale(1.01)` })
  }

  /** Am Bildschirmrand weiterscrollen, solange gezogen wird */
  const autoScroll = () => {
    const d = drag.current
    if (!d) return
    const speed = d.y < EDGE ? -(EDGE - d.y) / 4 : d.y > window.innerHeight - EDGE ? (d.y - (window.innerHeight - EDGE)) / 4 : 0
    if (speed) {
      window.scrollBy(0, speed)
      layout()
    }
    d.frame = requestAnimationFrame(autoScroll)
  }

  const onPointerDown = (k: K) => (e: ReactPointerEvent) => {
    if (e.button !== 0 || drag.current || order.length < 2) return
    // In Eingabefeldern bleibt langes Drücken fürs Einfügen/Markieren
    if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
    // Verschachtelte Listen (Ziele in einer Kategorie): nur die innerste reagiert
    e.stopPropagation()
    const startX = e.clientX
    const startY = e.clientY
    let started = false

    const cleanup = () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }

    const begin = () => {
      const keysNow = [...order]
      const rects = keysNow.map((x) => {
        const r = els.current.get(x)?.getBoundingClientRect()
        return { top: (r?.top ?? 0) + window.scrollY, height: r?.height ?? 0 }
      })
      const index = keysNow.indexOf(k)
      if (index < 0) return cleanup()
      started = true
      activeDrags++
      const gap = rects.length > 1 ? Math.max(0, rects[1].top - (rects[0].top + rects[0].height)) : 0
      drag.current = { key: k, keys: keysNow, rects, index, gap, startY, startScroll: window.scrollY, y: startY, target: index, frame: 0 }
      keysNow.forEach((x) => style(x, { transition: x === k ? 'none' : 'transform 180ms ease', willChange: 'transform' }))
      style(k, { position: 'relative', zIndex: '20', background, borderRadius: '1rem' })
      setDragging(k)
      navigator.vibrate?.(8)
      drag.current.frame = requestAnimationFrame(autoScroll)
    }

    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > SLOP) cleanup()
        return
      }
      drag.current!.y = ev.clientY
      layout()
    }

    const finish = (commit: boolean) => {
      cleanup()
      if (!started || !drag.current) return
      const d = drag.current
      drag.current = null
      activeDrags--
      cancelAnimationFrame(d.frame)
      // Ohne Übergang zurücksetzen – die neue Reihenfolge wird im selben Moment gerendert
      d.keys.forEach((x) => style(x, { transition: 'none', transform: '', position: '', zIndex: '', background: '', borderRadius: '', willChange: '' }))
      setDragging(null)
      // Der Klick nach dem Loslassen soll nichts aufklappen
      suppressClick.current = true
      setTimeout(() => (suppressClick.current = false), 80)
      if (commit && d.target !== d.index) {
        const next = [...d.keys]
        next.splice(d.target, 0, next.splice(d.index, 1)[0])
        setOverride(next)
        onReorder(next)
      }
    }
    const up = () => finish(true)
    const cancel = () => finish(false)

    const timer = setTimeout(begin, LONG_PRESS)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
  }

  /** Das Element, das sich bewegt */
  const item = (k: K) => (el: HTMLElement | null) => {
    if (el) els.current.set(k, el)
    else els.current.delete(k)
  }

  /** Die Fläche, die auf langes Drücken reagiert (kann das Element selbst sein). Optisch ändert sich nichts. */
  const handle = (k: K) => ({
    onPointerDown: onPointerDown(k),
    onClickCapture: (e: ReactMouseEvent) => {
      if (suppressClick.current) {
        e.stopPropagation()
        e.preventDefault()
      }
    },
    // Langes Drücken soll kein Kontextmenü öffnen
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  })

  /** Element und Anfasser in einem */
  const bind = (k: K) => ({ ref: item(k), ...handle(k) })

  return { order, bind, item, handle, dragging }
}
