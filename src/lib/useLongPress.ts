import { useRef, type MouseEvent, type PointerEvent } from 'react'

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
