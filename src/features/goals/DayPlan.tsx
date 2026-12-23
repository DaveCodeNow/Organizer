import { useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Repeat as RepeatIcon } from 'lucide-react'
import { SymbolIcon } from '../../components/icons'
import { db, type Todo } from '../../lib/db'
import { addDays, daysUntil, today } from '../../lib/dates'
import { CheckCircle, Chips, inputClass } from '../../components/ui'
import { TimePicker } from '../../components/TimePicker'
import { dayLabel, timeLabel } from './horizons'

/*
 * Gemeinsame Bausteine, um mehrere To-dos auf einen Tag zu legen (Block verschieben, Vorlage laden):
 * Zieltag wählen, Uhrzeiten mit den offenen To-dos des Tages vergleichen und Überschneidungen lösen lassen.
 */

export type Times = { start?: string; end?: string }
/** Ein To-do, das auf den Zieltag soll – `key` ist die To-do-ID bzw. die Position in der Vorlage */
export type PlanEntry = Times & { key: string; title: string; repeat?: boolean; /** Symbol der Kategorie */ emoji?: string }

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

/** „auf morgen“, „auf Montag“, „auf 4. Dez.“ – für Knöpfe und Meldungen */
export function onDay(iso: string) {
  const n = daysUntil(iso)
  if (n === 0) return 'auf heute'
  if (n === 1) return 'auf morgen'
  if (n === 2) return 'auf übermorgen'
  return dayLabel(iso).replace(/^am /, 'auf ')
}

/** Zieltag: Heute / Morgen / Übermorgen oder eigenes Datum */
export function DayPicker({ label, value, onChange }: { label: string; value: string | undefined; onChange: (day: string | undefined) => void }) {
  return (
    <div className="space-y-2">
      <span className="block text-sm font-semibold">{label}</span>
      <Chips value={TARGETS.find((x) => x.due() === value)?.id} options={TARGETS} onChange={(id) => onChange(TARGETS.find((x) => x.id === id)!.due())} />
      <input type="date" aria-label="Eigenes Datum" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} className={inputClass} />
    </div>
  )
}

/** Offene To-dos am Tag (ohne die, die gerade mitverschoben werden) – undefined, solange sie laden */
export function useDayTodos(day: string | undefined, exclude?: Set<string>) {
  return useLiveQuery(
    async () => (day ? (await db.todos.where('due').equals(day).toArray()).filter((t) => !t.done && !t.archived && !t.aside && !exclude?.has(t.id)) : []),
    [day, exclude],
  )
}

/**
 * Überschneidung je Eintrag: mit einem offenen To-do am Zieltag oder mit einem früheren (aktiven) Eintrag selbst.
 * Der Wert ist das To-do bzw. der Eintrag, mit dem es kollidiert.
 */
export function useConflicts(entries: PlanEntry[], times: Record<string, Times>, dayTodos: Todo[] | undefined, active?: Set<string>) {
  return useMemo(() => {
    const map = new Map<string, { title: string } & Times>()
    if (!dayTodos) return map
    const busy = dayTodos.filter((t) => t.start)
    const on = entries.filter((e) => !active || active.has(e.key))
    on.forEach((e, i) => {
      const own = times[e.key]
      if (!own?.start) return
      const b = busy.find((x) => overlaps(own, x))
      const o = on.slice(0, i).find((x) => times[x.key]?.start && overlaps(own, times[x.key]))
      if (b) map.set(e.key, b)
      else if (o) map.set(e.key, { title: o.title, ...times[o.key] })
    })
    return map
  }, [entries, times, dayTodos, active])
}

/**
 * Liste der Einträge mit Uhrzeit-Knopf (Zifferblatt) und Hinweis bei Überschneidung.
 * Mit `selected` lassen sich Einträge ab- und zuschalten (Vorlage laden); `note` ergänzt eine kleine Zeile je Eintrag.
 */
export function PlanList({
  entries,
  times,
  onTimes,
  conflicts,
  selected,
  onToggle,
  note,
}: {
  entries: PlanEntry[]
  times: Record<string, Times>
  onTimes: (times: Record<string, Times>) => void
  conflicts: Map<string, { title: string } & Times>
  selected?: Set<string>
  onToggle?: (key: string) => void
  note?: (e: PlanEntry) => ReactNode
}) {
  const [clock, setClock] = useState<string | null>(null)

  return (
    <>
      <ul className="overflow-hidden rounded-3xl bg-bg">
        {entries.map((e) => {
          const own = times[e.key] ?? {}
          const off = selected && !selected.has(e.key)
          const hit = off ? undefined : conflicts.get(e.key)
          const label = timeLabel(own)
          const extra = note?.(e)
          return (
            <li key={e.key} className={`border-b border-line/70 py-2 pr-4 last:border-0 ${onToggle ? 'pl-1' : 'pl-4'}`}>
              <div className="flex min-h-10 items-center gap-2">
                {onToggle && (
                  <button type="button" onClick={() => onToggle(e.key)} aria-label={off ? `${e.title} mitnehmen` : `${e.title} weglassen`} className="-my-1 grid size-10 shrink-0 place-items-center">
                    <CheckCircle checked={!off} small />
                  </button>
                )}
                <span className={`min-w-0 flex-1 text-[15px] ${off ? 'text-muted' : 'font-medium'}`}>
                  {e.emoji && <SymbolIcon value={e.emoji} size={15} className="mr-1.5 -mt-0.5 inline-block text-brand" />}
                  {e.title}
                </span>
                {e.repeat && <RepeatIcon size={14} className="shrink-0 text-muted" aria-label="Wiederkehrend" />}
                {label && (
                  <button
                    type="button"
                    disabled={off}
                    onClick={() => setClock(e.key)}
                    aria-label={`Uhrzeit für ${e.title} ändern`}
                    className="-my-1 -mr-1 grid h-10 shrink-0 place-items-center px-1 disabled:opacity-50"
                  >
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${hit ? 'bg-warn-soft text-warn ring-1 ring-warn/40' : 'bg-surface text-muted'}`}>{label}</span>
                  </button>
                )}
              </div>
              {extra && <p className={`pb-1 text-xs text-muted ${onToggle ? 'pl-11' : ''}`}>{extra}</p>}
              {hit && (
                <div className={`flex items-center justify-between gap-2 pb-1 ${onToggle ? 'pl-11' : ''}`}>
                  <p className="text-xs text-warn">
                    Überschneidet sich mit „{hit.title}“ {timeLabel(hit)}
                  </p>
                  <button type="button" onClick={() => onTimes({ ...times, [e.key]: {} })} className="-my-2 h-10 shrink-0 px-1 text-xs text-muted">
                    Ohne Uhrzeit
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {clock && (
        <TimePicker
          title="Neuer Beginn"
          value={times[clock]?.start ?? ''}
          onChange={(start) => onTimes({ ...times, [clock]: shift(times[clock] ?? {}, start) })}
          onClose={() => setClock(null)}
        />
      )}
    </>
  )
}
