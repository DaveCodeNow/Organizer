import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { ChevronLeft, ChevronRight, FileText, Plus, Repeat as RepeatIcon, Target } from 'lucide-react'
import { db, newId, type FixedCost, type Todo } from '../../lib/db'
import { addDays, daysUntil, formatDate, fromISO, startOfWeek, toISO, today } from '../../lib/dates'
import { navigate } from '../../lib/nav'
import { Button, CheckCircle, Segmented, Sheet, inputClass } from '../../components/ui'
import { timeLabel } from '../goals/horizons'
import { CategoriesContext, CategoryTag, categoryTints, createCategory, extractHashtag, findCategory, useCategories, useCategoriesQuery } from '../goals/categories'
import { repeatLabel } from '../goals/repeat'
import { useCheckTodo } from '../goals/useCheckTodo'
import { TodoEditor, type Draft } from '../goals/Todos'
import { WEEKDAY_LABELS, dotsOf, eventKey, eventTitle, fromMin, layoutDay, monthGrid, toMin, useCalendar, type CalEvent } from './calendar'

/*
 * Kalender der Übersicht: Woche (Standard), Tag und Monat.
 * Woche und Tag zeigen To-dos mit Uhrzeit als farbige Blöcke im Stundenraster, alles ohne Uhrzeit
 * (To-dos, Zieldaten, Vertragsfristen) oben unter „Allgemein“. Antippen einer freien Stelle legt dort ein To-do an –
 * es ist dasselbe To-do wie in „Ziele & To-dos“ (eine Tabelle), mit demselben Editor.
 */

type View = 'tag' | 'woche' | 'monat'
const VIEWS = [
  { id: 'tag', label: 'Tag' },
  { id: 'woche', label: 'Woche' },
  { id: 'monat', label: 'Monat' },
] as const

type TodoEvent = Extract<CalEvent, { kind: 'todo' }>
type Events = Map<string, CalEvent[]> | undefined
/** Tint-Klasse (`bg-cat-*`) je Kategorie-ID */
type Tints = Map<string, string>

/** Kräftige Variante zur Tint-Klasse, ohne Kategorie Salbeigrün */
const deepOf = (tint: string | undefined) => (tint ? `var(--color-${tint.replace(/^bg-/, '')}-deep)` : 'var(--color-brand)')

export function Calendar({ onEditCost }: { onEditCost: (c: FixedCost) => void }) {
  // Der Editor (Kategorie-Auswahl) braucht die Kategorien wie im Tab „Ziele & To-dos“
  const cats = useCategoriesQuery()
  return (
    <CategoriesContext.Provider value={cats}>
      <CalendarCard onEditCost={onEditCost} />
    </CategoriesContext.Provider>
  )
}

function CalendarCard({ onEditCost }: { onEditCost: (c: FixedCost) => void }) {
  const events = useCalendar()
  const cats = useCategories()
  const [view, setView] = useState<View>('woche')
  const [focus, setFocus] = useState(today())
  const [editing, setEditing] = useState<Draft | null>(null)
  const [opened, setOpened] = useState<{ e: TodoEvent; day: string } | null>(null)
  // Feste Farbe je Kategorie (nach Anlage-Reihenfolge), gleiche Tokens wie im Farbmodus der Liste
  const tints = useMemo(() => categoryTints(cats.map((c) => c.id), cats), [cats])

  const t = today()
  const f = fromISO(focus)
  const weekStart = startOfWeek(focus)
  const current = view === 'tag' ? focus === t : view === 'woche' ? weekStart === startOfWeek(t) : f.getMonth() === new Date().getMonth() && f.getFullYear() === new Date().getFullYear()
  const shift = (n: number) =>
    setFocus(view === 'tag' ? addDays(focus, n) : view === 'woche' ? addDays(focus, 7 * n) : toISO(new Date(f.getFullYear(), f.getMonth() + n, 1)))

  const weeks = Math.round(daysUntil(weekStart) / 7) - Math.round(daysUntil(startOfWeek(t)) / 7)
  const days = daysUntil(focus)
  const title =
    view === 'tag'
      ? days === 0
        ? 'Heute'
        : days === 1
          ? 'Morgen'
          : days === -1
            ? 'Gestern'
            : f.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
      : view === 'woche'
        ? weeks === 0
          ? 'Diese Woche'
          : weeks === 1
            ? 'Nächste Woche'
            : weeks === -1
              ? 'Letzte Woche'
              : `${formatDate(weekStart)} – ${formatDate(addDays(weekStart, 6))}`
        : f.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })

  const openDay = (d: string) => {
    setFocus(d)
    setView('tag')
  }
  const create = (day: string, start?: string) =>
    setEditing({ title: '', due: day, fixed: true, ...(start && { start, end: fromMin(Math.min(toMin(start) + 60, 23 * 60 + 55)) }) })
  // To-dos: in der Tagesansicht direkt bearbeiten, sonst (und Wiederholungen immer) erst die kleine Übersicht
  const openEvent = (e: CalEvent, day: string) => {
    if (e.kind === 'ziel') return navigate('goals')
    if (e.kind !== 'todo') return onEditCost(e.cost)
    if (view === 'tag' && !e.projected) setEditing(e.todo)
    else setOpened({ e, day })
  }

  return (
    <section className="rounded-3xl bg-surface px-3 pt-2 pb-3">
      <div className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1 truncate px-2 font-serif text-[19px] leading-[1.1] font-[600]">{title}</h2>
        {!current && (
          <button type="button" onClick={() => setFocus(t)} className="h-10 px-2 text-sm font-semibold text-brand">
            Heute
          </button>
        )}
        <button type="button" aria-label="Zurück" onClick={() => shift(-1)} className="grid size-10 place-items-center rounded-full text-muted hover:bg-bg">
          <ChevronLeft size={18} />
        </button>
        <button type="button" aria-label="Weiter" onClick={() => shift(1)} className="grid size-10 place-items-center rounded-full text-muted hover:bg-bg">
          <ChevronRight size={18} />
        </button>
        <button
          type="button"
          aria-label="Neues To-do"
          onClick={() => create(view === 'woche' && !current ? weekStart : view === 'monat' && !current ? toISO(new Date(f.getFullYear(), f.getMonth(), 1)) : focus)}
          className="grid size-10 place-items-center rounded-full text-brand hover:bg-bg"
        >
          <Plus size={20} />
        </button>
      </div>
      <div className="mt-1 mb-3">
        <Segmented value={view} options={VIEWS} onChange={setView} />
      </div>

      {view === 'woche' && <WeekView start={weekStart} events={events} tints={tints} onDay={openDay} onOpen={openEvent} onCreate={create} />}
      {view === 'tag' && <DayView day={focus} events={events?.get(focus) ?? []} tints={tints} onOpen={openEvent} onCreate={create} />}
      {view === 'monat' && <MonthView month={focus} events={events} onDay={openDay} />}

      {opened && <EventSheet e={opened.e} day={opened.day} tint={opened.e.todo.category ? tints.get(opened.e.todo.category) : undefined} onEdit={() => setEditing(opened.e.todo)} onClose={() => setOpened(null)} />}
      {editing && <TodoEditor todo={editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

const nowMinutes = () => {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

// ---------- Woche ----------

function WeekView({
  start,
  events,
  tints,
  onDay,
  onOpen,
  onCreate,
}: {
  start: string
  events: Events
  tints: Tints
  onDay: (d: string) => void
  onOpen: (e: CalEvent, day: string) => void
  onCreate: (day: string, start?: string) => void
}) {
  const t = today()
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const cols = { gridTemplateColumns: '2rem repeat(7, minmax(0, 1fr))' }
  const general = (d: string) => (events?.get(d) ?? []).filter((e) => e.kind !== 'todo' || !e.todo.start)

  return (
    <div>
      <div className="grid" style={cols}>
        <span />
        {days.map((d, i) => (
          <button key={d} type="button" onClick={() => onDay(d)} aria-label={fromISO(d).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} className="flex flex-col items-center gap-0.5 pb-1">
            <span className={`text-[11px] font-semibold ${d === t ? 'text-brand' : 'text-muted'}`}>{WEEKDAY_LABELS[i]}</span>
            <span className={`grid size-7 place-items-center rounded-full text-[13px] ${d === t ? 'bg-brand font-semibold text-surface' : ''}`}>{fromISO(d).getDate()}</span>
          </button>
        ))}
      </div>

      {/* Allgemein: alles ohne Uhrzeit, je Tag höchstens zwei, dann „+n“ (öffnet den Tag) */}
      <div className="grid border-t border-line/70 py-1" style={cols}>
        <span className="self-start pt-1 pr-1 text-right text-[9px] leading-tight font-semibold text-muted">Allg.</span>
        {days.map((d) => {
          const list = general(d)
          return (
            <div key={d} className="min-w-0 space-y-0.5 px-px">
              {list.slice(0, 2).map((e, i) => (
                <GeneralChip key={`${eventKey(e)}-${i}`} e={e} tints={tints} onClick={() => onOpen(e, d)} />
              ))}
              {list.length > 2 && (
                <button type="button" onClick={() => onDay(d)} className="block w-full rounded-md text-center text-[10px] font-semibold text-muted">
                  +{list.length - 2}
                </button>
              )}
            </div>
          )
        })}
      </div>

      <TimeGrid days={days} events={events} tints={tints} hourHeight={44} onOpen={onOpen} onCreate={onCreate} />
    </div>
  )
}

function GeneralChip({ e, tints, onClick }: { e: CalEvent; tints: Tints; onClick: () => void }) {
  const style =
    e.kind === 'todo'
      ? `${(e.todo.category && tints.get(e.todo.category)) || 'bg-sand'} text-ink ${e.todo.done ? 'line-through opacity-50' : ''} ${e.projected ? 'opacity-60' : ''}`
      : e.kind === 'ziel'
        ? 'border border-brand/60 text-brand'
        : 'bg-warn-soft text-warn'
  return (
    <button type="button" onClick={onClick} className={`block w-full truncate rounded-md px-1 py-0.5 text-left text-[10px] leading-tight font-medium ${style}`}>
      {eventTitle(e)}
    </button>
  )
}

// ---------- Stundenraster (Woche und Tag) ----------

function TimeGrid({
  days,
  events,
  tints,
  hourHeight,
  wide,
  onOpen,
  onCreate,
}: {
  days: string[]
  events: Events
  tints: Tints
  hourHeight: number
  /** Tagesansicht: Blöcke mit Haken und Uhrzeit */
  wide?: boolean
  onOpen: (e: CalEvent, day: string) => void
  onCreate: (day: string, start?: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const t = today()
  const showsToday = days.includes(t)
  const [now, setNow] = useState(nowMinutes)
  useEffect(() => {
    const i = setInterval(() => setNow(nowMinutes()), 60_000)
    return () => clearInterval(i)
  }, [])
  // Beim Öffnen und Blättern: ab 7 Uhr (heute ab zwei Stunden vor jetzt) – aber nie hinter dem ersten Termin, damit keiner versteckt ist
  const firstHour = Math.min(...days.flatMap((d) => layoutDay(events?.get(d)).map((p) => Math.floor(p.top / 60))), 24)
  useLayoutEffect(() => {
    const preferred = showsToday ? Math.max(Math.floor(nowMinutes() / 60) - 2, 7) : 7
    if (ref.current) ref.current.scrollTop = Math.max(Math.min(preferred, firstHour) - 0.25, 0) * hourHeight
  }, [days[0], days.length, showsToday, hourHeight, firstHour])

  // Freie Stelle antippen: To-do zur angetippten halben Stunde
  const create = (ev: MouseEvent<HTMLDivElement>, day: string) => {
    if (ev.target !== ev.currentTarget) return
    const y = ev.clientY - ev.currentTarget.getBoundingClientRect().top
    const min = Math.min(Math.floor((y / hourHeight) * 2) * 30, 23 * 60)
    onCreate(day, fromMin(min))
  }

  return (
    <div ref={ref} className="h-[26rem] overflow-y-auto overscroll-contain border-t border-line/70 [scrollbar-width:none]">
      <div className="relative grid" style={{ height: 24 * hourHeight, gridTemplateColumns: `2rem repeat(${days.length}, minmax(0, 1fr))` }}>
        <div className="relative">
          {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
            <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] text-muted tabular-nums" style={{ top: h * hourHeight }}>
              {h}:00
            </span>
          ))}
        </div>
        {days.map((d) => (
          <div
            key={d}
            onClick={(ev) => create(ev, d)}
            className="relative border-l border-line/60"
            style={{ backgroundImage: `repeating-linear-gradient(to bottom, color-mix(in srgb, var(--color-line) 60%, transparent) 0 1px, transparent 1px ${hourHeight}px)` }}
          >
            {layoutDay(events?.get(d)).map((p) => (
              <Block key={`${eventKey(p.e)}-${d}`} p={p} day={d} hourHeight={hourHeight} tint={p.e.todo.category ? tints.get(p.e.todo.category) : undefined} wide={wide} onOpen={onOpen} />
            ))}
            {d === t && (
              <div className="pointer-events-none absolute inset-x-0 z-10 h-px bg-brand" style={{ top: (now / 60) * hourHeight }}>
                <span className="absolute -top-[3px] -left-[3px] size-[7px] rounded-full bg-brand" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function Block({
  p,
  day,
  hourHeight,
  tint,
  wide,
  onOpen,
}: {
  p: ReturnType<typeof layoutDay>[number]
  day: string
  hourHeight: number
  tint: string | undefined
  wide?: boolean
  onOpen: (e: CalEvent, day: string) => void
}) {
  const cats = useCategories()
  const { check, pendingColor } = useCheckTodo(cats)
  const { todo, projected } = p.e
  const pending = pendingColor(todo.id)
  const done = todo.done || !!pending
  const height = Math.max((p.length / 60) * hourHeight - 2, 18)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(p.e, day)}
      onKeyDown={(ev) => ev.key === 'Enter' && onOpen(p.e, day)}
      className={`absolute flex gap-1.5 overflow-hidden rounded-lg text-left ${tint ?? 'bg-sand'} ${wide ? 'px-2 py-1' : 'px-[3px] py-0.5'} ${
        projected ? 'opacity-55' : done ? 'opacity-60' : ''
      }`}
      style={{
        top: (p.top / 60) * hourHeight + 1,
        height,
        left: `calc(${(p.col / p.cols) * 100}% + 1px)`,
        width: `calc(${100 / p.cols}% - 2px)`,
        borderLeft: `${wide ? 3 : 2}px ${projected ? 'dotted' : 'solid'} ${deepOf(tint)}`,
      }}
    >
      {wide && !projected && (
        <button
          type="button"
          aria-label={todo.done ? 'Als offen markieren' : 'Erledigt'}
          onClick={(ev) => {
            ev.stopPropagation()
            check(todo, ev.currentTarget, tint)
          }}
          className="-my-1 -ml-1.5 grid w-8 shrink-0 place-items-center self-start py-1"
        >
          <CheckCircle checked={done} color={pending} small />
        </button>
      )}
      <span className="min-w-0 flex-1">
        {/* Schmale Wochenspalten: Silbentrennung, aber nie Buchstabe für Buchstabe umbrechen – lieber am Rand abschneiden */}
        <span className={`block hyphens-auto ${wide ? 'break-words text-[13px] leading-tight font-semibold' : 'text-[10px] leading-[1.15] font-medium'} ${done ? 'line-through' : ''}`}>
          {todo.title}
        </span>
        {wide && height >= 34 && (
          <span className="flex items-center gap-1 text-[11px] text-ink/70 tabular-nums">
            {timeLabel(todo)}
            {todo.repeat && <RepeatIcon size={11} />}
          </span>
        )}
      </span>
    </div>
  )
}

// ---------- Tag ----------

function DayView({
  day,
  events,
  tints,
  onOpen,
  onCreate,
}: {
  day: string
  events: CalEvent[]
  tints: Tints
  onOpen: (e: CalEvent, day: string) => void
  onCreate: (day: string, start?: string) => void
}) {
  const cats = useCategories()
  const { check, pendingColor } = useCheckTodo(cats)
  const [text, setText] = useState('')
  const general = events.filter((e) => e.kind !== 'todo' || !e.todo.start)

  const add = async (e: FormEvent) => {
    e.preventDefault()
    // „#Kategorie“ im Titel wie im To-do-Editor
    const { title: clean, category: hashtag } = extractHashtag(text)
    if (!clean) return
    const category = hashtag ? await createCategory(hashtag) : undefined
    await db.todos.add({ id: newId(), title: clean, due: day, fixed: true, category, done: false, createdAt: Date.now() } as Todo)
    setText('')
  }

  return (
    <div>
      <p className="px-2 pb-1 text-xs font-semibold text-muted">Allgemein</p>
      {general.length > 0 && (
        <ul className="mb-2 overflow-hidden rounded-2xl bg-bg">
          {general.map((e, i) => (
            <li key={`${eventKey(e)}-${i}`} className="border-b border-line/70 last:border-0">
              {e.kind === 'todo' && !e.projected ? (
                <div className="flex min-h-11 items-center">
                  <button
                    type="button"
                    aria-label={e.todo.done ? 'Als offen markieren' : 'Erledigt'}
                    onClick={(ev) => check(e.todo, ev.currentTarget, e.todo.category ? tints.get(e.todo.category) : undefined)}
                    className="grid min-h-11 w-11 shrink-0 place-items-center"
                  >
                    <CheckCircle checked={e.todo.done || !!pendingColor(e.todo.id)} color={pendingColor(e.todo.id)} />
                  </button>
                  <button type="button" onClick={() => onOpen(e, day)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 pr-3 text-left">
                    <span className={`min-w-0 flex-1 text-[15px] ${e.todo.done || pendingColor(e.todo.id) ? 'text-muted line-through' : 'font-medium'}`}>{e.todo.title}</span>
                    {e.todo.category && <span className={`size-2 shrink-0 rounded-full`} style={{ background: deepOf(tints.get(e.todo.category)) }} />}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => onOpen(e, day)} className="flex min-h-11 w-full items-center gap-3 px-3 text-left">
                  {e.kind === 'todo' ? (
                    <RepeatIcon size={18} className="shrink-0 text-muted" />
                  ) : e.kind === 'ziel' ? (
                    <Target size={18} className="shrink-0 text-brand" />
                  ) : (
                    <FileText size={18} className="shrink-0 text-warn" />
                  )}
                  <span className={`min-w-0 flex-1 text-[15px] ${e.kind === 'todo' ? 'text-muted' : 'font-medium'}`}>{eventTitle(e)}</span>
                  <span className="shrink-0 text-xs text-muted">{e.kind === 'todo' ? 'Wiederholung' : e.kind === 'ziel' ? 'Ziel' : e.kind === 'kuendigen' ? 'Kündigungsfrist' : 'Vertrag'}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mb-3 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="To-do für diesen Tag" enterKeyHint="done" className={inputClass} />
        <button
          type="submit"
          aria-label="To-do hinzufügen"
          disabled={!text.trim()}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink transition active:scale-95 disabled:opacity-40"
        >
          <Plus size={20} />
        </button>
      </form>

      <TimeGrid days={[day]} events={new Map([[day, events]])} tints={tints} hourHeight={56} wide onOpen={onOpen} onCreate={onCreate} />
    </div>
  )
}

// ---------- Monat ----------

function MonthView({ month, events, onDay }: { month: string; events: Events; onDay: (d: string) => void }) {
  const t = today()
  const m = fromISO(month).getMonth()
  return (
    <div>
      <div className="grid grid-cols-7 text-center">
        {WEEKDAY_LABELS.map((w) => (
          <span key={w} className="pb-1 text-[11px] font-semibold text-muted">
            {w}
          </span>
        ))}
        {monthGrid(month).map((d) => {
          const dots = dotsOf(events?.get(d))
          return (
            <button
              key={d}
              type="button"
              onClick={() => onDay(d)}
              aria-label={fromISO(d).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}
              className={`flex flex-col items-center gap-1 rounded-2xl py-1 transition active:scale-95 ${fromISO(d).getMonth() !== m ? 'opacity-40' : ''}`}
            >
              <span className={`grid size-9 place-items-center rounded-full text-sm ${d === t ? 'bg-brand font-semibold text-surface' : ''}`}>{fromISO(d).getDate()}</span>
              <span className="flex h-1.5 gap-0.5">
                {dots.map((c) => (
                  <span key={c} className={`size-1.5 rounded-full ${c}`} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
      <p className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted">
        <Legend color="bg-caramel" label="To-do" />
        <Legend color="bg-brand" label="Ziel" />
        <Legend color="bg-warn" label="Vertragsfrist" />
      </p>
    </div>
  )
}

const Legend = ({ color, label }: { color: string; label: string }) => (
  <span className="flex items-center gap-1.5">
    <span className={`size-1.5 rounded-full ${color}`} /> {label}
  </span>
)

// ---------- Kleine Übersicht zu einem To-do (Woche, Wiederholungen) ----------

function EventSheet({ e, day, tint, onEdit, onClose }: { e: TodoEvent; day: string; tint: string | undefined; onEdit: () => void; onClose: () => void }) {
  const cats = useCategories()
  const { check, pendingColor } = useCheckTodo(cats)
  const { todo, projected } = e
  const cat = findCategory(cats, todo.category)
  const pending = pendingColor(todo.id)
  const when = [fromISO(day).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }), timeLabel(todo)].filter(Boolean).join(' · ')

  return (
    <Sheet open onClose={onClose} title={todo.title}>
      <div className="space-y-4 pb-2">
        <div className="space-y-1.5 text-sm">
          <p className="font-medium">{when}</p>
          {cat && (
            <p className="text-muted">
              <CategoryTag cat={cat} size={14} />
            </p>
          )}
          {todo.repeat && todo.due && (
            <p className="flex items-center gap-1.5 text-muted">
              <RepeatIcon size={14} /> {repeatLabel(todo.repeat, todo.due)}
            </p>
          )}
          {projected && <p className="text-muted">Dieser Termin entsteht, sobald der vorige ({formatDate(todo.due!)}) abgehakt ist. Änderungen gelten für die ganze Wiederholung.</p>}
        </div>

        {!projected && (
          <button
            type="button"
            onClick={(ev) => {
              check(todo, ev.currentTarget, tint)
              setTimeout(onClose, todo.done ? 0 : 700)
            }}
            className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-bg px-4 text-left"
          >
            <CheckCircle checked={todo.done || !!pending} color={pending} />
            <span className="text-[15px] font-medium">{todo.done ? 'Erledigt – wieder öffnen' : 'Als erledigt abhaken'}</span>
          </button>
        )}

        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            onClose()
            onEdit()
          }}
        >
          {projected ? 'Wiederholung bearbeiten' : 'Bearbeiten'}
        </Button>
      </div>
    </Sheet>
  )
}
