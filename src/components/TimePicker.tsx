import { useRef, useState, type PointerEvent } from 'react'
import { Button, Sheet } from './ui'

/**
 * Uhrzeit wählen per Zifferblatt: erst die Stunde (außen 1–12, innen 13–00), dann die Minute (5er-Schritte).
 * Zeiger lassen sich ziehen oder Zahlen antippen; nach dem Loslassen der Stunde geht es automatisch zu den Minuten.
 */
export function TimePicker({ title, value, onChange, onClose }: { title: string; value: string; onChange: (v: string) => void; onClose: () => void }) {
  const [h0, m0] = (value || '09:00').split(':').map(Number)
  const [hour, setHour] = useState(h0)
  const [minute, setMinute] = useState(m0)
  const [mode, setMode] = useState<'h' | 'm'>('h')
  const dial = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  // Zeigerstellung → Wert. Innerhalb des Rings zwischen innen und außen entscheidet der Abstand zur Mitte.
  const pick = (e: PointerEvent) => {
    const r = dial.current!.getBoundingClientRect()
    const dx = e.clientX - (r.left + r.width / 2)
    const dy = e.clientY - (r.top + r.height / 2)
    const angle = (Math.atan2(dx, -dy) * 180) / Math.PI + 360
    const step = Math.round(angle / 30) % 12
    if (mode === 'h') {
      const inner = Math.hypot(dx, dy) < ((OUTER + INNER) / 2) * (r.width / SIZE)
      setHour(inner ? (step === 0 ? 0 : step + 12) : step === 0 ? 12 : step)
    } else {
      setMinute(step * 5)
    }
  }

  const sel = mode === 'h' ? hour : minute
  const selPos = mode === 'h' ? pos(hour % 12, hour === 0 || hour > 12 ? INNER : OUTER) : pos(minute / 5, OUTER)

  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="flex flex-col items-center gap-5 pt-1 pb-2">
        <div className="flex items-baseline gap-1 font-serif text-5xl leading-[1.1]">
          <button type="button" onClick={() => setMode('h')} className={`rounded-2xl px-3 py-1 ${mode === 'h' ? 'bg-sand text-ink' : 'text-muted'}`}>
            {pad(hour)}
          </button>
          <span className="text-muted">:</span>
          <button type="button" onClick={() => setMode('m')} className={`rounded-2xl px-3 py-1 ${mode === 'm' ? 'bg-sand text-ink' : 'text-muted'}`}>
            {pad(minute)}
          </button>
        </div>

        <div
          ref={dial}
          className="relative aspect-square w-full max-w-[17rem] touch-none select-none rounded-full bg-bg"
          onPointerDown={(e) => {
            dragging.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            pick(e)
          }}
          onPointerMove={(e) => dragging.current && pick(e)}
          onPointerUp={() => {
            dragging.current = false
            if (mode === 'h') setMode('m')
          }}
          onPointerCancel={() => (dragging.current = false)}
        >
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 size-full" aria-hidden>
            <circle cx={C} cy={C} r={3} className="fill-brand" />
            <line x1={C} y1={C} x2={selPos.x} y2={selPos.y} strokeWidth={2} className="stroke-brand" />
            <circle cx={selPos.x} cy={selPos.y} r={17} className="fill-brand" />
          </svg>
          {mode === 'h'
            ? [...Array(12)].flatMap((_, i) => [
                <Num key={`o${i}`} i={i} r={OUTER} label={String(i === 0 ? 12 : i)} active={hour === (i === 0 ? 12 : i)} />,
                <Num key={`i${i}`} i={i} r={INNER} label={i === 0 ? '00' : String(i + 12)} active={hour === (i === 0 ? 0 : i + 12)} small />,
              ])
            : [...Array(12)].map((_, i) => <Num key={i} i={i} r={OUTER} label={pad(i * 5)} active={sel === i * 5} />)}
        </div>

        <div className="flex w-full gap-2">
          <Button variant="ghost" className="flex-1" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            className="flex-1"
            onClick={() => {
              onChange(`${pad(hour)}:${pad(minute)}`)
              onClose()
            }}
          >
            Übernehmen
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

const SIZE = 272
const C = SIZE / 2
const OUTER = 110
const INNER = 72

const pad = (n: number) => String(n).padStart(2, '0')
const pos = (i: number, r: number) => ({ x: C + r * Math.sin((i * Math.PI) / 6), y: C - r * Math.cos((i * Math.PI) / 6) })

function Num({ i, r, label, active, small }: { i: number; r: number; label: string; active: boolean; small?: boolean }) {
  const p = pos(i, r)
  return (
    <span
      className={`pointer-events-none absolute grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center ${small ? 'text-xs' : 'text-[15px]'} ${active ? 'font-semibold text-surface' : small ? 'text-muted' : 'text-ink'}`}
      style={{ left: `${(p.x / SIZE) * 100}%`, top: `${(p.y / SIZE) * 100}%` }}
    >
      {label}
    </span>
  )
}
