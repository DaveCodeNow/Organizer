import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { db, newId, type WeekBlock } from '../../lib/db'
import { Button, IconButton, Sheet, inputClass } from '../../components/ui'
import { TimePicker } from '../../components/TimePicker'
import { confirmDialog } from '../../components/Confirm'
import { CATEGORY_TINTS } from '../goals/categories'
import { timeLabel } from '../goals/horizons'

/**
 * Wochenzeitplan: grobe Zeiträume für Aktivitäten („Deep Work“ Mo–Fr 9:00–12:30), unabhängig von den To-dos.
 * In der Übersicht als dezente Zeile (was gerade läuft bzw. als Nächstes kommt), antippen öffnet den Plan.
 */

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']

/** Wochentag als 0 = Montag … 6 = Sonntag */
const weekdayOf = (d = new Date()) => (d.getDay() + 6) % 7
const hm = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
const fromMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const byStart = (a: WeekBlock, b: WeekBlock) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)
const blocksOn = (blocks: WeekBlock[], day: number) => blocks.filter((b) => b.days.includes(day)).sort(byStart)
const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Gleiche Aktivität → gleiche Farbe, nach erstem Auftreten */
function activityTints(blocks: WeekBlock[]) {
  const titles: string[] = []
  for (const b of [...blocks].sort((a, b) => a.createdAt - b.createdAt)) {
    const key = b.title.trim().toLowerCase()
    if (!titles.includes(key)) titles.push(key)
  }
  return (b: WeekBlock) => CATEGORY_TINTS[titles.indexOf(b.title.trim().toLowerCase()) % CATEGORY_TINTS.length]
}

/** Aktuelle Uhrzeit, jede halbe Minute neu – damit „Jetzt“ von selbst weiterrückt */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

/** Dezente Zeile in der Übersicht: laufender Block, sonst der nächste heute; ohne Blöcke der Einstieg zum Anlegen. */
export function WeekPlanLine() {
  const blocks = useLiveQuery(() => db.weekBlocks.toArray(), [])
  const [open, setOpen] = useState(false)
  const now = useNow()
  if (!blocks) return null

  const time = hm(now)
  const todays = blocksOn(blocks, weekdayOf(now))
  const current = todays.find((b) => b.start <= time && time < b.end)
  const next = todays.find((b) => b.start > time)
  const f = (t: string) => t.replace(/^0(?=\d)/, '')

  let text
  if (blocks.length === 0) text = <>Wochenplan anlegen</>
  else if (current)
    text = (
      <>
        Jetzt <span className="font-semibold text-ink">{current.title}</span> · bis {f(current.end)}
      </>
    )
  else if (next)
    text = (
      <>
        Ab {f(next.start)} <span className="font-semibold text-ink">{next.title}</span>
      </>
    )
  else text = <>Wochenplan · heute nichts mehr geplant</>

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-10 w-full items-center gap-2.5 py-1 text-left text-sm text-muted">
        <CalendarClock size={15} className="shrink-0 text-brand" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{text}</span>
        <ChevronRight size={16} className="shrink-0" aria-hidden />
      </button>
      {open && <WeekPlanSheet blocks={blocks} now={now} onClose={() => setOpen(false)} />}
    </>
  )
}

type Draft = { id?: string; title: string; days: number[]; start: string; end: string }

function WeekPlanSheet({ blocks, now, onClose }: { blocks: WeekBlock[]; now: Date; onClose: () => void }) {
  const todayIdx = weekdayOf(now)
  const [day, setDay] = useState(todayIdx)
  const [editing, setEditing] = useState<Draft | null>(null)
  const tint = activityTints(blocks)
  const list = blocksOn(blocks, day)
  const time = hm(now)

  const add = () => {
    // Vorschlag: im Anschluss an den letzten Block des Tages, eine Stunde lang
    const last = list.at(-1)?.end ?? '09:00'
    const start = minutes(last) >= 23 * 60 ? '09:00' : last
    setEditing({ title: '', days: [day], start, end: fromMinutes(Math.min(minutes(start) + 60, 23 * 60 + 55)) })
  }

  return (
    <Sheet open onClose={onClose} title="Wochenplan">
      <p className="-mt-1 mb-4 text-sm text-muted">Grobe Zeiträume für deine Woche – unabhängig von den To-dos.</p>

      <WeekGrid blocks={blocks} tint={tint} day={day} today={todayIdx} now={now} onDay={setDay} />

      <h3 className="mt-5 mb-2 font-serif text-[19px] leading-[1.1] font-[600]">{WEEKDAYS_LONG[day]}</h3>
      {list.length === 0 ? (
        <p className="py-2 text-sm text-muted">Für diesen Tag ist noch nichts geplant.</p>
      ) : (
        <ul className="overflow-hidden rounded-3xl bg-bg">
          {list.map((b) => {
            const live = day === todayIdx && b.start <= time && time < b.end
            return (
              <li key={b.id} className="border-b border-line/70 last:border-0">
                <button
                  type="button"
                  onClick={() => setEditing({ id: b.id, title: b.title, days: b.days, start: b.start, end: b.end })}
                  className={`flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left ${live ? 'bg-sand' : ''}`}
                >
                  <span className={`size-3 shrink-0 rounded-full ${tint(b)}`} aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium">{b.title}</span>
                  <span className="shrink-0 text-sm text-ink/75">{live ? `jetzt · bis ${b.end.replace(/^0(?=\d)/, '')}` : timeLabel(b)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <Button variant="secondary" onClick={add} className="mt-3 w-full">
        <Plus size={18} /> Zeitraum hinzufügen
      </Button>

      {editing && <BlockEditor draft={editing} blocks={blocks} onClose={() => setEditing(null)} />}
    </Sheet>
  )
}

/** Wochenansicht Mo–So: Blöcke als farbige Balken nach Uhrzeit; Spalte antippen wählt den Tag. */
function WeekGrid({
  blocks,
  tint,
  day,
  today,
  now,
  onDay,
}: {
  blocks: WeekBlock[]
  tint: (b: WeekBlock) => string
  day: number
  today: number
  now: Date
  onDay: (d: number) => void
}) {
  // Sichtbarer Bereich: mindestens 8–20 Uhr, sonst so weit, wie die Blöcke reichen (auf volle Stunden)
  const from = Math.min(8 * 60, ...blocks.map((b) => Math.floor(minutes(b.start) / 60) * 60))
  const to = Math.max(20 * 60, ...blocks.map((b) => Math.ceil(minutes(b.end) / 60) * 60))
  const span = to - from
  const y = (t: string) => ((minutes(t) - from) / span) * 100
  const hours: number[] = []
  for (let h = Math.ceil(from / 180) * 3; h * 60 < to; h += 3) if (h * 60 > from) hours.push(h)
  const nowPos = y(hm(now))

  return (
    <div className="flex gap-1.5">
      {/* Stundenleiste */}
      <div className="relative mt-7 h-48 w-5 shrink-0 text-[10px] text-muted">
        {hours.map((h) => (
          <span key={h} className="absolute right-0 -translate-y-1/2" style={{ top: `${((h * 60 - from) / span) * 100}%` }}>
            {h}
          </span>
        ))}
      </div>
      <div className="grid flex-1 grid-cols-7 gap-1">
        {WEEKDAYS.map((label, i) => (
          <button key={label} type="button" onClick={() => onDay(i)} aria-label={WEEKDAYS_LONG[i]} aria-pressed={i === day} className="flex flex-col items-stretch">
            <span
              className={`mx-auto mb-1.5 grid h-6 min-w-8 place-items-center rounded-full px-1 text-xs ${
                i === day ? 'bg-brand font-semibold text-surface' : i === today ? 'font-semibold text-ink' : 'text-muted'
              }`}
            >
              {label}
            </span>
            <span className={`relative block h-48 overflow-hidden rounded-xl ${i === day ? 'bg-sand/60' : 'bg-bg'}`}>
              {hours.map((h) => (
                <span key={h} className="absolute inset-x-0 border-t border-line/60" style={{ top: `${((h * 60 - from) / span) * 100}%` }} />
              ))}
              {blocksOn(blocks, i).map((b) => (
                <span
                  key={b.id}
                  className={`absolute inset-x-0.5 rounded-md ${tint(b)}`}
                  style={{ top: `${y(b.start)}%`, height: `max(${y(b.end) - y(b.start)}%, 3px)` }}
                  title={`${b.title} ${timeLabel(b)}`}
                />
              ))}
              {i === today && nowPos > 0 && nowPos < 100 && <span className="absolute inset-x-0 h-0.5 bg-brand" style={{ top: `${nowPos}%` }} />}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Zeitraum anlegen/bearbeiten: Aktivität, Von/Bis, Wochentage. Änderungen gelten für alle gewählten Tage. */
function BlockEditor({ draft, blocks, onClose }: { draft: Draft; blocks: WeekBlock[]; onClose: () => void }) {
  const [title, setTitle] = useState(draft.title)
  const [days, setDays] = useState(draft.days)
  const [start, setStart] = useState(draft.start)
  const [end, setEnd] = useState(draft.end)
  const [clock, setClock] = useState<'start' | 'end' | null>(null)

  // Bereits verwendete Aktivitäten als Vorschläge (gleiche Schreibweise → gleiche Farbe)
  const known = [...new Map(blocks.map((b) => [b.title.trim().toLowerCase(), b.title.trim()])).values()]
  const suggestions = known.filter((t) => !sameTitle(t, title) && t.toLowerCase().includes(title.trim().toLowerCase())).slice(0, 6)

  const invalidTime = end <= start
  const valid = title.trim() && days.length > 0 && !invalidTime
  const clashes = invalidTime
    ? []
    : blocks.filter((b) => b.id !== draft.id && b.start < end && start < b.end && b.days.some((d) => days.includes(d)))

  const toggleDay = (d: number) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort())
  const preset = (ds: number[]) => setDays(ds)

  const save = async () => {
    if (!valid) return
    const data = { title: title.trim(), days, start, end }
    if (draft.id) await db.weekBlocks.update(draft.id, data)
    else await db.weekBlocks.add({ id: newId(), ...data, createdAt: Date.now() })
    onClose()
  }
  const remove = async () => {
    if (!draft.id) return
    const where = draft.days.length > 1 ? ` (an allen ${draft.days.length} Tagen)` : ''
    if (await confirmDialog(`„${draft.title}“${where} aus dem Wochenplan löschen?`)) {
      await db.weekBlocks.delete(draft.id)
      onClose()
    }
  }

  return (
    <Sheet open onClose={onClose} title={draft.id ? 'Zeitraum bearbeiten' : 'Neuer Zeitraum'}>
      <form
        className="space-y-4 pt-1"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="space-y-2">
          <input
            autoFocus={!draft.id}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Aktivität, z. B. Deep Work"
            className={inputClass}
            aria-label="Aktivität"
          />
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((t) => (
                <button key={t} type="button" onClick={() => setTitle(t)} className="h-9 rounded-full border border-line bg-surface px-3.5 text-sm text-muted">
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <span className="block px-1 text-xs text-muted">Von</span>
            <button type="button" onClick={() => setClock('start')} className={`${inputClass} text-left`}>
              {start}
            </button>
          </div>
          <div className="space-y-1">
            <span className="block px-1 text-xs text-muted">Bis</span>
            <button type="button" onClick={() => setClock('end')} className={`${inputClass} text-left`}>
              {end}
            </button>
          </div>
        </div>
        {invalidTime && <p className="-mt-2 text-xs text-warn">Das Ende muss nach dem Beginn liegen.</p>}

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="px-1 text-xs text-muted">Tage</span>
            <span className="flex gap-1">
              <button type="button" onClick={() => preset([0, 1, 2, 3, 4])} className="h-8 rounded-full px-2.5 text-xs text-muted hover:bg-bg">
                Mo–Fr
              </button>
              <button type="button" onClick={() => preset([0, 1, 2, 3, 4, 5, 6])} className="h-8 rounded-full px-2.5 text-xs text-muted hover:bg-bg">
                Jeden Tag
              </button>
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => toggleDay(i)}
                aria-pressed={days.includes(i)}
                className={`grid h-10 place-items-center rounded-full border text-sm font-medium transition active:scale-95 ${
                  days.includes(i) ? 'border-brand bg-brand-soft text-brand-ink' : 'border-line bg-surface text-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {clashes.length > 0 && (
          <p className="text-xs text-muted">
            Überschneidet sich mit{' '}
            {clashes
              .map((b) => `${b.title} ${timeLabel(b)} (${b.days.filter((d) => days.includes(d)).map((d) => WEEKDAYS[d]).join(', ')})`)
              .join('; ')}
            .
          </p>
        )}

        <div className="flex items-center gap-2 pt-1">
          {draft.id && (
            <IconButton label="Löschen" tone="danger" onClick={() => void remove()}>
              <Trash2 size={19} />
            </IconButton>
          )}
          <Button type="submit" disabled={!valid} className="flex-1">
            Speichern
          </Button>
        </div>
      </form>

      {clock && (
        <TimePicker
          title={clock === 'start' ? 'Beginn' : 'Ende'}
          value={clock === 'start' ? start : end}
          onChange={(v) => {
            if (clock === 'end') return setEnd(v)
            // Beginn verschieben: Dauer bleibt erhalten
            const dur = Math.max(minutes(end) - minutes(start), 15)
            setStart(v)
            setEnd(fromMinutes(Math.min(minutes(v) + dur, 23 * 60 + 55)))
          }}
          onClose={() => setClock(null)}
        />
      )}
    </Sheet>
  )
}
