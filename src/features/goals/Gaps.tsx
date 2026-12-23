import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, ChevronDown, Plus } from 'lucide-react'
import { SymbolIcon } from '../../components/icons'
import { db, type Todo } from '../../lib/db'
import { addDays, daysUntil, formatDate, relativeDate, today } from '../../lib/dates'
import { Chips, Sheet } from '../../components/ui'
import { TimePicker } from '../../components/TimePicker'
import { toast } from '../../components/Toast'
import { byTime, dayLabel, isFixed, timeLabel } from './horizons'
import { findCategory, useCategories } from './categories'
import { isPlanned } from './repeat'

/*
 * Lücken im Tagesplan: freie Zeit zwischen den To-dos mit Uhrzeit, innerhalb des eigenen Tagesrahmens (z. B. 8–22 Uhr).
 * Heute zählt erst ab jetzt. Lücken lassen sich mit offenen To-dos ohne Uhrzeit oder einem neuen To-do füllen.
 */

const MIN_GAP = 15
const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

export type Gap = { start: number; end: number }

/** Tagesrahmen, pro Gerät gemerkt */
const BOUNDS_KEY = 'gaps.day'
const DEFAULT_BOUNDS = { from: '08:00', to: '22:00' }
function loadBounds(): { from: string; to: string } {
  try {
    return { ...DEFAULT_BOUNDS, ...JSON.parse(localStorage.getItem(BOUNDS_KEY) ?? '{}') }
  } catch {
    return DEFAULT_BOUNDS
  }
}

/** „45 Min.“, „1 Std.“, „1 Std. 30 Min.“ */
export function durationLabel(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return `${m} Min.`
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`
}

/** Freie Zeitfenster eines Tages. `todos`: alle nicht archivierten To-dos mit Uhrzeit an diesem Tag (auch erledigte – die Zeit war belegt). */
export function findGaps(todos: Pick<Todo, 'start' | 'end'>[], day: string, bounds = loadBounds()): Gap[] {
  let from = toMin(bounds.from)
  const to = toMin(bounds.to)
  if (day < today()) return []
  if (day === today()) {
    const d = new Date()
    from = Math.max(from, Math.ceil((d.getHours() * 60 + d.getMinutes()) / 5) * 5)
  }
  const busy = todos
    .filter((t) => t.start)
    .map((t) => {
      const s = toMin(t.start!)
      return [s, t.end ? toMin(t.end) : Math.min(s + 60, 24 * 60)] as const
    })
    .sort((a, b) => a[0] - b[0])
  const gaps: Gap[] = []
  let cursor = from
  for (const [s, e] of busy) {
    const end = Math.min(s, to)
    if (end - cursor >= MIN_GAP) gaps.push({ start: cursor, end })
    cursor = Math.max(cursor, e)
  }
  if (to - cursor >= MIN_GAP) gaps.push({ start: cursor, end: to })
  return gaps
}

/** Dezenter Hinweis unter einer Gruppe: „2 Lücken · 3 Std. frei“ bzw. „Keine Lücken mehr“ – öffnet das Lücken-Sheet */
export function GapHint({ todos, day, prefix, onOpen }: { todos: Todo[]; day: string; /** z. B. „Montag“ in Gruppen über mehrere Tage */ prefix?: string; onOpen: () => void }) {
  const gaps = findGaps(
    todos.filter((t) => t.due === day && t.start && !t.archived && !t.aside),
    day,
  )
  const free = gaps.reduce((sum, g) => sum + g.end - g.start, 0)
  return (
    <div className="mt-1 flex justify-end">
      <button type="button" onClick={onOpen} className="flex h-8 items-center px-1 text-xs text-muted transition active:scale-95">
        {prefix && `${prefix}: `}
        {!gaps.length ? 'Keine Lücken mehr' : `${gaps.length === 1 ? '1 Lücke' : `${gaps.length} Lücken`} · ${durationLabel(free)} frei`}
      </button>
    </div>
  )
}

type Draft = Partial<Todo> & { title: string }

export function GapsSheet({ day: initialDay, onNew, onClose }: { day: string; onNew: (draft: Draft) => void; onClose: () => void }) {
  const [day, setDay] = useState(initialDay)
  const [bounds, setBounds] = useState(loadBounds)
  const [clock, setClock] = useState<'from' | 'to' | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const all = useLiveQuery(() => db.todos.toArray(), [])
  const cats = useCategories()

  const timed = useMemo(() => (all ?? []).filter((t) => t.due === day && t.start && !t.archived && !t.aside).sort(byTime), [all, day])
  const gaps = useMemo(() => findGaps(timed, day, bounds), [timed, day, bounds])

  // Offene To-dos ohne Uhrzeit, die an diesem Tag passen: zuerst die des Tages, dann Überfällige, Zeiträume, ohne Termin
  const candidates = useMemo(() => {
    const t = today()
    const rank = (x: Todo) => (x.due === day ? 0 : x.due && x.due < t ? 1 : x.due ? 2 : 3)
    return (all ?? [])
      .filter((x) => !x.done && !x.archived && !x.aside && !x.start && !isPlanned(x))
      .filter((x) => x.due === day || !x.due || (x.due < t && x.due < day) || (!isFixed(x) && x.due >= day))
      .sort((a, b) => rank(a) - rank(b) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.createdAt - b.createdAt)
  }, [all, day])

  const saveBounds = (next: typeof bounds) => {
    if (toMin(next.to) <= toMin(next.from)) return toast('Das Ende muss nach dem Beginn liegen')
    setBounds(next)
    localStorage.setItem(BOUNDS_KEY, JSON.stringify(next))
  }

  // Zeitplan und Lücken ineinander, nach Uhrzeit
  const rows = [
    ...timed.map((t) => ({ at: toMin(t.start!), todo: t })),
    ...gaps.map((g, i) => ({ at: g.start, gap: g, index: i })),
  ].sort((a, b) => a.at - b.at || ('gap' in a ? 1 : -1))

  const past = day < today()

  return (
    <>
      <Sheet open onClose={onClose} title="Lücken">
        <div className="space-y-4 pt-1 pb-2">
          <div className="flex items-center justify-between">
            <button type="button" aria-label="Vorheriger Tag" onClick={() => (setDay(addDays(day, -1)), setOpen(null))} className="grid size-10 place-items-center rounded-full text-muted active:scale-90">
              <ChevronLeft size={20} />
            </button>
            <span className="text-[15px] font-semibold">
              {dayLabel(day).replace(/^am /, '')}
              {daysUntil(day) >= 0 && daysUntil(day) < 7 && <span className="font-normal text-muted"> · {formatDate(day)}</span>}
            </span>
            <button type="button" aria-label="Nächster Tag" onClick={() => (setDay(addDays(day, 1)), setOpen(null))} className="grid size-10 place-items-center rounded-full text-muted active:scale-90">
              <ChevronRight size={20} />
            </button>
          </div>

          <p className="-mt-2 text-center text-xs text-muted">
            Tag von{' '}
            <button type="button" onClick={() => setClock('from')} className="h-8 px-0.5 font-semibold text-ink underline decoration-line underline-offset-4">
              {bounds.from}
            </button>{' '}
            bis{' '}
            <button type="button" onClick={() => setClock('to')} className="h-8 px-0.5 font-semibold text-ink underline decoration-line underline-offset-4">
              {bounds.to}
            </button>
            {day === today() && ' · ab jetzt'}
          </p>

          {past ? (
            <p className="px-1 text-center text-sm text-muted">Der Tag ist schon vorbei.</p>
          ) : (
            <ul className="overflow-hidden rounded-3xl bg-bg">
              {rows.map((r) =>
                'todo' in r && r.todo ? (
                  <li key={r.todo.id} className="flex min-h-11 items-center gap-3 border-b border-line/70 px-4 py-2 last:border-0">
                    <span className="w-24 shrink-0 text-xs text-muted">{timeLabel(r.todo)}</span>
                    <span className={`min-w-0 flex-1 truncate text-sm ${r.todo.done ? 'text-muted line-through' : ''}`}>{r.todo.title}</span>
                  </li>
                ) : (
                  'gap' in r &&
                  r.gap && (
                    <GapRow
                      key={`gap-${r.gap.start}`}
                      gap={r.gap}
                      open={open === r.index}
                      onToggle={() => setOpen(open === r.index ? null : r.index)}
                      candidates={candidates}
                      catEmoji={(t) => findCategory(cats, t.category)?.emoji}
                      day={day}
                      onNew={onNew}
                      onFilled={() => setOpen(null)}
                    />
                  )
                ),
              )}
              {!rows.length && <li className="px-4 py-4 text-center text-sm text-muted">Nichts mehr frei an diesem Tag.</li>}
            </ul>
          )}
          {!past && gaps.length === 0 && rows.length > 0 && <p className="px-1 text-center text-xs text-muted">Keine Lücken – der Tag ist voll.</p>}
        </div>
      </Sheet>
      {clock && (
        <TimePicker
          title={clock === 'from' ? 'Tag beginnt' : 'Tag endet'}
          value={bounds[clock]}
          onChange={(v) => saveBounds({ ...bounds, [clock]: v })}
          onClose={() => setClock(null)}
        />
      )}
    </>
  )
}

const DURATIONS = [15, 30, 45, 60, 90, 120]

function GapRow({
  gap,
  open,
  onToggle,
  candidates,
  catEmoji,
  day,
  onNew,
  onFilled,
}: {
  gap: Gap
  open: boolean
  onToggle: () => void
  candidates: Todo[]
  catEmoji: (t: Todo) => string | undefined
  day: string
  onNew: (draft: Draft) => void
  onFilled: () => void
}) {
  const length = gap.end - gap.start
  const options = [...DURATIONS.filter((d) => d < length).map((d) => ({ id: String(d), label: durationLabel(d) })), { id: String(length), label: 'Ganze Lücke' }]
  const [duration, setDuration] = useState(String(Math.min(60, length)))
  const [showAll, setShowAll] = useState(false)
  const start = fromMin(gap.start)
  const end = fromMin(gap.start + Math.min(+duration, length))
  const shown = showAll ? candidates : candidates.slice(0, 6)

  const fill = async (t: Todo) => {
    // Wiederkehrende: ursprünglichen Termin merken, damit die nächsten am gewohnten Tag kommen (wie beim Block-Verschieben)
    const origin = t.repeat && t.due !== day ? (t.movedFrom ?? t.due) : t.movedFrom
    await db.todos.update(t.id, { due: day, fixed: true, start, end, movedFrom: origin === day ? undefined : origin })
    toast(`„${t.title}“ um ${start.replace(/^0/, '')} eingeplant`)
    onFilled()
  }

  return (
    <li className="border-b border-line/70 last:border-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-11 w-full items-center gap-3 bg-sand/60 px-4 py-2 text-left">
        <span className="w-24 shrink-0 text-xs font-medium text-ink">{timeLabel({ start: fromMin(gap.start), end: fromMin(gap.end) })}</span>
        <span className="min-w-0 flex-1 text-sm text-ink">{durationLabel(length)} frei</span>
        <ChevronDown size={16} className={`shrink-0 text-ink/70 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-3 bg-surface px-4 pt-3 pb-3">
          {options.length > 1 && (
            <div className="space-y-1.5">
              <span className="block text-xs text-muted">Wie lange?</span>
              <Chips value={duration} options={options} onChange={setDuration} />
            </div>
          )}
          <div className="space-y-1">
            <span className="block text-xs text-muted">Füllen mit · {timeLabel({ start, end })}</span>
            {candidates.length === 0 && <p className="py-1 text-sm text-muted">Keine offenen To-dos ohne Uhrzeit.</p>}
            <ul>
              {shown.map((t) => {
                const emoji = catEmoji(t)
                const meta = !t.due ? 'ohne Termin' : t.due === day ? undefined : t.due < today() ? `seit ${formatDate(t.due)}` : isFixed(t) ? dayLabel(t.due) : `bis ${relativeDate(t.due)}`
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => fill(t)} className="flex min-h-10 w-full items-center gap-2 text-left transition active:scale-[.99]">
                      <Plus size={16} className="shrink-0 text-brand" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {emoji && <SymbolIcon value={emoji} size={14} className="mr-1.5 -mt-0.5 inline-block text-brand" />}
                        {t.title}
                      </span>
                      {meta && <span className="shrink-0 text-xs text-muted">{meta}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            {candidates.length > shown.length && (
              <button type="button" onClick={() => setShowAll(true)} className="h-8 text-xs text-muted">
                Alle {candidates.length} zeigen
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNew({ title: '', due: day, fixed: true, start, end })}
            className="flex h-10 items-center gap-1.5 text-sm font-semibold text-brand"
          >
            <Plus size={16} /> Neues To-do in dieser Lücke
          </button>
        </div>
      )}
    </li>
  )
}
