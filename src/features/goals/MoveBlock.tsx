import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Repeat as RepeatIcon } from 'lucide-react'
import { SymbolIcon } from '../../components/icons'
import { db, type Todo } from '../../lib/db'
import { addDays, daysUntil, formatDate, today } from '../../lib/dates'
import { Button, Chips, Sheet, inputClass } from '../../components/ui'
import { TimePicker } from '../../components/TimePicker'
import { toast } from '../../components/Toast'
import { dayLabel, timeLabel } from './horizons'
import type { CategoryInfo } from './categories'

/*
 * Einen ganzen Kategorie-Block einer Zeitgruppe (z. B. „Putzen“ in Heute) auf einen anderen Tag legen.
 * Ohne Uhrzeiten geht das direkt; Uhrzeiten werden mit den To-dos des Zieltags verglichen –
 * überschneidet sich etwas, muss dafür eine neue Zeit gewählt (oder die Uhrzeit weggelassen) werden.
 */

type Times = { start?: string; end?: string }

const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const LATEST = 23 * 60 + 55

/** Zeitfenster in Minuten; ohne Ende wird wie im Editor eine Stunde angenommen */
const span = ({ start, end }: Times) => {
  const s = toMin(start!)
  return [s, end ? toMin(end) : Math.min(s + 60, 24 * 60)] as const
}
const overlaps = (a: Times, b: Times) => {
  const [as, ae] = span(a)
  const [bs, be] = span(b)
  return as < be && bs < ae
}

/** Neuer Beginn, die Dauer bleibt; passt das Ende nicht mehr in den Tag, endet es um 23:55 (oder entfällt) */
function shift(t: Times, start: string): Times {
  if (!t.start || !t.end) return { start }
  const end = toMin(start) + toMin(t.end) - toMin(t.start)
  const s = toMin(start)
  return { start, end: end <= LATEST ? fromMin(end) : s < LATEST ? fromMin(LATEST) : undefined }
}

const TARGETS = [
  { id: 'heute', label: 'Heute', due: () => today() },
  { id: 'morgen', label: 'Morgen', due: () => addDays(today(), 1) },
  { id: 'übermorgen', label: 'Übermorgen', due: () => addDays(today(), 2) },
] as const

/** „auf morgen“, „auf Montag“, „auf 4. Dez.“ – für Knopf und Meldung */
function onDay(iso: string) {
  const n = daysUntil(iso)
  if (n === 0) return 'auf heute'
  if (n === 1) return 'auf morgen'
  if (n === 2) return 'auf übermorgen'
  return dayLabel(iso).replace(/^am /, 'auf ')
}

export function MoveBlock({ cat, items, onClose }: { cat: CategoryInfo; items: Todo[]; onClose: () => void }) {
  // Vorschlag: alle am selben Tag → einen Tag später, Überfällige → heute
  const [target, setTarget] = useState<string | undefined>(() => {
    const days = new Set(items.map((t) => t.due))
    const only = days.size === 1 ? items[0].due : undefined
    if (!only) return undefined
    return only < today() ? today() : addDays(only, 1)
  })
  const [times, setTimes] = useState<Record<string, Times>>(() => Object.fromEntries(items.map((t) => [t.id, { start: t.start, end: t.end }])))
  const [clock, setClock] = useState<string | null>(null)

  const ids = useMemo(() => new Set(items.map((t) => t.id)), [items])
  // Belegte Zeiten am Zieltag (offene To-dos mit Uhrzeit, die nicht mitverschoben werden)
  const busy = useLiveQuery(
    async () => (target ? (await db.todos.where('due').equals(target).toArray()).filter((t) => t.start && !t.done && !t.archived && !ids.has(t.id)) : []),
    [target, ids],
  )

  // Kollision je To-do: mit einem To-do am Zieltag oder mit einem früheren aus dem Block selbst (falls sie von verschiedenen Tagen kommen)
  const conflicts = useMemo(() => {
    const map = new Map<string, Todo | undefined>()
    if (!target || !busy) return map
    items.forEach((t, i) => {
      const own = times[t.id]
      if (!own.start) return
      const hit = busy.find((b) => overlaps(own, b)) ?? items.slice(0, i).find((o) => times[o.id].start && overlaps(own, times[o.id]))
      if (hit) map.set(t.id, hit)
    })
    return map
  }, [target, busy, items, times])

  const sameDay = !!target && items.every((t) => t.due === target)
  const hasRepeat = items.some((t) => t.repeat)

  const move = async () => {
    if (!target || conflicts.size) return
    await db.todos.bulkUpdate(
      items.map((t) => {
        const { start, end } = times[t.id]
        // Wiederkehrende: ursprünglichen Termin merken, damit die nächsten am gewohnten Tag kommen
        const origin = t.repeat ? (t.movedFrom ?? t.due) : undefined
        return { key: t.id, changes: { due: target, fixed: true, start, end: start ? end : undefined, movedFrom: origin === target ? undefined : origin } }
      }),
    )
    toast(`${cat.name} ${onDay(target)} verschoben`)
    onClose()
  }

  const chip = TARGETS.find((x) => x.due() === target)?.id

  return (
    <>
      <Sheet open onClose={onClose} title={`${cat.name} verschieben`}>
        <div className="space-y-5 pt-1 pb-2">
          <div className="space-y-2">
            <span className="block text-sm font-semibold">Auf welchen Tag?</span>
            <Chips value={chip} options={TARGETS} onChange={(id) => setTarget(TARGETS.find((x) => x.id === id)!.due())} />
            <input type="date" aria-label="Eigenes Datum" value={target ?? ''} onChange={(e) => setTarget(e.target.value || undefined)} className={inputClass} />
          </div>

          <div className="space-y-2">
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              <SymbolIcon value={cat.emoji} size={15} className="shrink-0 text-brand" />
              {items.length} {items.length === 1 ? 'To-do' : 'To-dos'}
            </span>
            <ul className="overflow-hidden rounded-3xl bg-bg">
              {items.map((t) => {
                const own = times[t.id]
                const hit = conflicts.get(t.id)
                const label = timeLabel(own)
                return (
                  <li key={t.id} className="border-b border-line/70 px-4 py-2 last:border-0">
                    <div className="flex min-h-10 items-center gap-2">
                      <span className="min-w-0 flex-1 text-[15px] font-medium">{t.title}</span>
                      {t.repeat && <RepeatIcon size={14} className="shrink-0 text-muted" aria-label="Wiederkehrend" />}
                      {label && (
                        <button
                          type="button"
                          onClick={() => setClock(t.id)}
                          aria-label={`Uhrzeit für ${t.title} ändern`}
                          className="-my-1 -mr-1 grid h-10 shrink-0 place-items-center px-1"
                        >
                          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${hit ? 'bg-warn-soft text-warn ring-1 ring-warn/40' : 'bg-surface text-muted'}`}>{label}</span>
                        </button>
                      )}
                    </div>
                    {hit && (
                      <div className="flex items-center justify-between gap-2 pb-1">
                        <p className="text-xs text-warn">
                          Überschneidet sich mit „{hit.title}“ {timeLabel(ids.has(hit.id) ? times[hit.id] : hit)}
                        </p>
                        <button type="button" onClick={() => setTimes({ ...times, [t.id]: {} })} className="-my-2 h-10 shrink-0 px-1 text-xs text-muted">
                          Ohne Uhrzeit
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {conflicts.size > 0 ? (
              <p className="px-1 text-xs text-muted">Tippe auf die markierte Uhrzeit, um eine neue zu wählen.</p>
            ) : (
              hasRepeat && <p className="px-1 text-xs text-muted">Wiederkehrende werden nur dieses Mal verschoben, die nächsten kommen am gewohnten Tag.</p>
            )}
          </div>

          <Button onClick={move} disabled={!target || sameDay || conflicts.size > 0 || !busy} className="w-full">
            {target && !sameDay ? `${onDay(target).replace(/^a/, 'A')} verschieben` : 'Verschieben'}
          </Button>
          {target && target < today() && <p className="-mt-3 text-center text-xs text-muted">Der Tag liegt in der Vergangenheit ({formatDate(target)}).</p>}
        </div>
      </Sheet>
      {clock && (
        <TimePicker
          title="Neuer Beginn"
          value={times[clock].start ?? ''}
          onChange={(start) => setTimes({ ...times, [clock]: shift(times[clock], start) })}
          onClose={() => setClock(null)}
        />
      )}
    </>
  )
}
