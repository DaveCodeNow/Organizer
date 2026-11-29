import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Sun } from 'lucide-react'
import { SymbolIcon } from './icons'
import { clearToast } from './Toast'
import { allTones, burst, centerOf, rain, reducedMotion, vibrate, type Tone } from '../lib/celebrate'

/*
 * Karte von unten für die großen Momente der Abhak-Feier – nacheinander, nie zwei gleichzeitig.
 * „todo“: ein To-do der Stufe Wichtig · „day“: Heute ist alles erledigt · „week“: Wochenziel erreicht.
 */

export type Celebration =
  | { kind: 'todo'; title: string; sub: string; symbol?: string; tone: Tone }
  | { kind: 'day'; title: string; sub: string }
  | { kind: 'week'; title: string; sub: string; goal: number; /** Anteil vor dem Abhaken, 0–1 */ from: number }

type Listener = (c: Celebration) => void
const listeners = new Set<Listener>()

export function celebrate(c: Celebration) {
  listeners.forEach((l) => l(c))
}

const SHOW_MS = 2700
const OUT_MS = 300

export function Celebrations() {
  const [queue, setQueue] = useState<Array<Celebration & { key: number }>>([])
  const [leaving, setLeaving] = useState(false)
  const current = queue[0]

  useEffect(() => {
    const l: Listener = (c) => setQueue((q) => [...q, { ...c, key: Date.now() + Math.random() }])
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])

  useEffect(() => {
    if (!current) return
    clearToast()
    if (current.kind !== 'todo') vibrate([30, 50, 30, 50, 60])
    const out = setTimeout(() => setLeaving(true), SHOW_MS)
    const next = setTimeout(() => {
      setLeaving(false)
      setQueue((q) => q.slice(1))
    }, SHOW_MS + OUT_MS)
    return () => {
      clearTimeout(out)
      clearTimeout(next)
    }
  }, [current?.key])

  if (!current) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] px-4">
      <div
        key={current.key}
        role="status"
        className={`mx-auto flex max-w-lg items-center gap-3.5 rounded-3xl border border-line bg-surface px-4 py-3.5 ${
          leaving
            ? 'motion-safe:animate-[sink-out_.3s_ease-in_forwards] motion-reduce:animate-[fade-out_.3s_forwards]'
            : 'motion-safe:animate-[rise-in_.38s_cubic-bezier(.2,.8,.3,1)] motion-reduce:animate-[fade-in_.3s]'
        }`}
      >
        <Badge key={current.key} c={current} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-lg leading-[1.15] font-[600]">{current.title}</p>
          <p className="mt-0.5 text-[13px] text-muted">{current.sub}</p>
        </div>
      </div>
    </div>
  )
}

function Badge({ c }: { c: Celebration }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [full, setFull] = useState(false)

  // Erst wenn die Karte oben ist: Wochenring füllen bzw. Blättchen regnen lassen
  useEffect(() => {
    const t = setTimeout(() => {
      if (c.kind === 'day') rain(allTones())
      if (c.kind === 'week') {
        setFull(true)
        if (!reducedMotion()) setTimeout(() => ref.current && burst(centerOf(ref.current), { soft: '', deep: '' }, 3, { n: 22, dist: [40, 90], colors: allTones() }), 850)
      }
    }, 380)
    return () => clearTimeout(t)
  }, [c])

  if (c.kind === 'todo')
    return (
      <span className="grid size-12 shrink-0 place-items-center rounded-full" style={{ background: c.tone.soft, color: c.tone.deep }}>
        {c.symbol ? <SymbolIcon value={c.symbol} size={22} /> : <CircleCheck size={22} />}
      </span>
    )
  if (c.kind === 'day')
    return (
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-cat-brot text-cat-brot-deep">
        <Sun size={22} />
      </span>
    )
  const r = 21
  const len = 2 * Math.PI * r
  return (
    <span ref={ref} className="relative grid size-12 shrink-0 place-items-center">
      <svg viewBox="0 0 48 48" className="absolute inset-0 size-12 -rotate-90" aria-hidden>
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="4" className="stroke-sand" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          className="stroke-brand transition-[stroke-dashoffset] duration-900 ease-out motion-reduce:transition-none"
          strokeDasharray={len}
          strokeDashoffset={full ? 0 : len * (1 - Math.min(c.from, 1))}
        />
      </svg>
      <b className="relative font-serif text-[15px] font-[600] text-brand">{c.goal}</b>
    </span>
  )
}
