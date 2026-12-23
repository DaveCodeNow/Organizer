import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarArrowRight, Check, ChevronDown, ChevronRight, CirclePause, Plus, CircleCheck, Repeat as RepeatIcon, RotateCcw, Signal, StickyNote, Target, TimerOff, Trash2, Undo2, X } from 'lucide-react'
import { useLongPress } from '../../lib/useLongPress'
import { SymbolIcon } from '../../components/icons'
import { db, type Level, type Repeat, type Todo, newId } from '../../lib/db'
import { addDays, formatDate, fromISO, relativeDate, startOfWeek, toISO, today } from '../../lib/dates'
import { Button, CheckCircle, Chips, EmptyState, Field, SectionTitle, Sheet, fieldClass, inputClass } from '../../components/ui'
import { GROUPS, GROUP_LABELS, HORIZONS, byTime, dayLabel, groupOf, horizonOf, isFixed, isNow, timeLabel, type GroupId } from './horizons'
import { CategoryPicker, categoryTints, createCategory, extractHashtag, findCategory, useCategories, type CategoryInfo } from './categories'
import { LEVEL_POINTS, isSignal, levelInfo, nextLevel, pointsLabel, pointsOf, usePointsSettings, weekStats } from './points'
import { LevelDots, LevelPicker, ReviewCard, WeekProgress } from './PointsUI'
import { toast } from '../../components/Toast'
import { confirmDialog } from '../../components/Confirm'
import { TimePicker } from '../../components/TimePicker'
import { REPEATS, isPlanned, nextDueOf, repeatLabel, skipTodo, toggleTodo, visibleFrom } from './repeat'
import { useCheckTodo } from './useCheckTodo'
import { MoveBlock } from './MoveBlock'
import { GapHint, GapsSheet } from './Gaps'
import { DayNoteText, NoteButton, NoteSheet, saveDayNote, useDayNote } from './Notes'
import { FilterBar, GoalPicker, GoalsHeading, isFiltering, matchesFilter, NO_FILTER, type TodoFilter } from './goalLinks'


export function Todos({
  onReport,
  colors,
  filter = NO_FILTER,
  signalOnly = false,
  onClearSignal,
  onEditFilter,
  onClearFilter,
}: {
  onReport: (week: string) => void
  colors?: boolean
  /** Nur To-dos bestimmter Ziele/Kategorien zeigen (Trichter im Header) */
  filter?: TodoFilter
  /** Signal statt Rauschen: nur wichtige To-dos (Signal-Knopf im Header) */
  signalOnly?: boolean
  onClearSignal?: () => void
  onEditFilter?: () => void
  onClearFilter?: () => void
}) {
  const all = useLiveQuery(() => db.todos.toArray(), [])
  // Archivierte (erledigt und entfernt) bleiben nur für die Punkte-Rückblicke erhalten.
  const todos = useMemo(() => all?.filter((t) => !t.archived), [all])
  // Angezeigt wird nur, was zum Filter passt; die Lücken im Tag rechnen weiter mit allen To-dos
  const filtering = isFiltering(filter) || signalOnly
  const visible = useMemo(() => todos?.filter((t) => matchesFilter(t, filter) && (!signalOnly || isSignal(t))), [todos, filter, signalOnly])
  const goalNames = useLiveQuery(async () => new Map((await db.goals.toArray()).map((g) => [g.id, g.title])), [])
  const cats = useCategories()
  const points = usePointsSettings()
  const week = useMemo(() => (points.enabled && all ? weekStats(all, cats, startOfWeek()) : undefined), [points.enabled, all, cats])
  // null = zu, Todo ohne id = neues To-do
  const [editing, setEditing] = useState<Draft | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [showPlanned, setShowPlanned] = useState(false)
  // Seitenleiste mit den beiseitegelegten To-dos (Zeile „Beiseitegelegt“ unter der Ansichtsauswahl)
  const [asideOpen, setAsideOpen] = useState(false)
  // Auswahlmodus (langes Drücken auf ein To-do): IDs der gewählten To-dos, null = kein Auswahlmodus
  const [selected, setSelected] = useState<Set<string> | null>(null)
  // Kategorie-Block, der gerade auf einen anderen Tag gelegt wird
  const [moving, setMoving] = useState<{ cat: CategoryInfo; items: Todo[] } | null>(null)
  // Tag, dessen Lücken gerade im Sheet stehen
  const [gapsDay, setGapsDay] = useState<string | null>(null)

  const { groups, done, planned, aside } = useMemo(() => {
    // Alle beiseitegelegten, unabhängig vom Filter – sie stehen in der Seitenleiste, nicht in der Liste
    const aside = (todos ?? []).filter((t) => t.aside && !t.done).sort((a, b) => b.createdAt - a.createdAt)
    const active = (visible ?? []).filter((t) => !t.aside)
    // Wiederkehrende To-dos mit fernem Termin erst kurz vorher zeigen (z. B. jährliche 4 Wochen vorher)
    const planned = active.filter((t) => isPlanned(t)).sort((a, b) => a.due!.localeCompare(b.due!))
    const open = active.filter((t) => !t.done && !isPlanned(t)).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || byTime(a, b) || a.createdAt - b.createdAt)
    const groups = GROUPS.map((id) => ({ id, items: open.filter((t) => groupOf(t.due) === id) })).filter((g) => g.items.length > 0)
    const done = (visible ?? []).filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    return { groups, done, planned, aside }
  }, [visible, todos])

  // Auswahlmodus: „Alle auswählen“ meint alles, was gerade zu sehen ist (eingeklappte Abschnitte nicht)
  const selectable = useMemo(
    () => [...groups.flatMap((g) => g.items), ...(showPlanned ? planned : []), ...(showDone ? done : [])],
    [groups, planned, done, showPlanned, showDone],
  )
  const selecting = selected !== null
  const toggleSelected = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const startSelecting = (id: string) => setSelected(new Set([id]))
  // Langes Drücken auf eine Kategorie-Zeile: alle To-dos darunter auswählen – sind sie schon alle gewählt, wieder abwählen
  const selectBlock = (items: Todo[]) => () =>
    setSelected((cur) => {
      const ids = items.map((t) => t.id)
      const next = new Set(cur)
      if (cur && ids.every((id) => cur.has(id))) ids.forEach((id) => next.delete(id))
      else ids.forEach((id) => next.add(id))
      return next
    })

  // Punkte für heute: schon heute erledigte (auch archivierte) + noch offene in „Heute“ (Überfällige zählen erst, wenn sie auf heute gesetzt werden).
  const todayPoints = useMemo(() => {
    if (!points.enabled || !all) return undefined
    const t = today()
    const earned = all.filter((x) => x.done && x.doneAt && toISO(new Date(x.doneAt)) === t).reduce((sum, x) => sum + pointsOf(x), 0)
    const open = groups.find((g) => g.id === 'heute')?.items.reduce((sum, x) => sum + pointsOf(x), 0) ?? 0
    return { earned, open }
  }, [points.enabled, all, groups])
  // Alles für heute abgehakt (und dabei Punkte gesammelt) → kleiner Text statt der Gruppe „Heute“
  const allDoneToday = !!todayPoints && todayPoints.earned > 0 && !groups.some((g) => g.id === 'heute')
  const allDoneText = todayPoints && (
    <>
      Du hast heute <span className="font-semibold text-ink">{pointsLabel(todayPoints.earned)}</span> gesammelt.
    </>
  )

  /** Überfällige auf heute setzen (fester Tag) – dann zählen sie auch wieder bei den Tagespunkten. */
  const moveToToday = async (items: Todo[]) => {
    await db.todos.bulkUpdate(items.map((t) => ({ key: t.id, changes: { due: today(), fixed: true } })))
    toast(items.length === 1 ? 'Auf heute verschoben' : `${items.length} To-dos auf heute verschoben`)
  }

  /**
   * Zeitplan für heute aufgeben: alle offenen To-dos von heute verlieren ihre Uhrzeit und stehen wieder als normale Liste.
   * Wiederkehrende merken sich die Uhrzeit der Serie (`seriesStart`), damit das Folge-To-do sie wieder hat.
   */
  const clearTodayTimes = async (items: Todo[]) => {
    const timed = items.filter((t) => t.start && !t.done)
    if (!timed.length) return
    const n = timed.length
    if (!(await confirmDialog(`Uhrzeiten von ${n === 1 ? 'einem To-do' : `${n} To-dos`} für heute entfernen?`, 'Entfernen'))) return
    await db.todos.bulkUpdate(
      timed.map((t) => ({
        key: t.id,
        changes: {
          start: undefined,
          end: undefined,
          ...(t.repeat && !t.seriesStart && { seriesStart: t.start, seriesEnd: t.end }),
        },
      })),
    )
    toast(n === 1 ? 'Uhrzeit entfernt' : `${n} Uhrzeiten entfernt`)
  }

  if (!todos || !visible) return null
  const goalName = (t: Todo) => (t.goal ? goalNames?.get(t.goal) : undefined)
  // Gemeinsame Props jeder Zeile: Bearbeiten bzw. im Auswahlmodus an-/abwählen, langes Drücken startet die Auswahl
  const rowProps = (t: Todo) => ({
    todo: t,
    goal: goalName(t),
    onEdit: () => setEditing(t),
    selected: selected ? selected.has(t.id) : undefined,
    onSelect: () => (selecting ? toggleSelected(t.id) : startSelecting(t.id)),
    // Langes Drücken wählt das To-do sofort aus; auf ein schon gewähltes beendet es die Auswahl
    onLongPress: () => (!selected ? startSelecting(t.id) : selected.has(t.id) ? setSelected(null) : toggleSelected(t.id)),
  })
  // Neues To-do im Filter: ist genau ein Ziel bzw. eine Kategorie gewählt, wird sie vorbelegt
  const preset = { goal: filter.goals.length === 1 ? filter.goals[0] : undefined, category: filter.cats.length === 1 ? filter.cats[0] : undefined }

  return (
    <>
      {selecting && (
        <div className="fixed inset-x-0 top-0 z-40 border-b border-line bg-bg pt-[env(safe-area-inset-top)] animate-[fade-in_.15s_ease-out]">
          <div className="mx-auto max-w-lg">
            <SelectionBar selected={selected} selectable={selectable} onChange={setSelected} onDone={() => setSelected(null)} />
          </div>
        </div>
      )}

      {/* Neues To-do: schwebender Knopf über der Tab-Leiste, damit man beim Planen weiter unten nicht hochscrollen muss */}
      {!selecting && (
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(max(0.5rem,env(safe-area-inset-bottom))+5.5rem)] z-30">
        <div className="mx-auto flex max-w-lg justify-end px-5">
          <button
            type="button"
            aria-label="Neues To-do"
            title="Neues To-do"
            onClick={() => setEditing({ title: '', due: today(), fixed: true, ...preset })}
            className="pointer-events-auto grid size-14 place-items-center rounded-full bg-brand text-surface ring-4 ring-bg transition hover:brightness-105 active:scale-95"
          >
            <Plus size={26} strokeWidth={2.2} />
          </button>
        </div>
      </div>
      )}

      {/* Dauerhaft zwischen Ansichtsauswahl und Liste: öffnet die beiseitegelegten To-dos */}
      <div className="flex px-5">
        <button
          type="button"
          onClick={() => setAsideOpen(true)}
          className="-ml-1 flex h-10 items-center gap-2 px-1 text-sm text-muted transition active:scale-95"
        >
          <CirclePause size={16} className="shrink-0 text-brand" />
          Beiseitegelegt{aside.length > 0 && <span className="font-semibold text-ink">· {aside.length}</span>}
          <ChevronRight size={15} className="shrink-0" />
        </button>
      </div>

      {points.enabled && week && (
        <div className="space-y-1 px-5 pt-1">
          <ReviewCard onOpen={onReport} />
          <WeekProgress points={week.total} goal={points.weeklyGoal} label="diese Woche" onClick={() => onReport(week.start)} />
        </div>
      )}

      {signalOnly && onClearSignal && <SignalBar count={visible.filter((t) => !t.done).length} onClear={onClearSignal} />}
      {isFiltering(filter) && onEditFilter && onClearFilter && (
        <div className="pt-1">
          <FilterBar filter={filter} count={visible.filter((t) => !t.done).length} onEdit={onEditFilter} onClear={onClearFilter} />
        </div>
      )}

      {filtering && visible.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">{signalOnly && !isFiltering(filter) ? 'Keine wichtigen To-dos – gerade alles ruhig.' : 'Keine To-dos für diesen Filter.'}</p>
      ) : todos.length === 0 ? (
        <EmptyState icon={CircleCheck} title="Nichts zu tun?" text="Lege ein To-do an und wähle, bis wann es erledigt sein soll." />
      ) : (
        // Unten Platz lassen, damit der schwebende Knopf das letzte To-do nicht verdeckt
        <div className="mt-4 space-y-5 px-5 pb-20">
          {groups.length === 0 && (
            <div className="rounded-3xl bg-brand-soft px-5 py-6 text-center">
              <CircleCheck size={28} strokeWidth={1.75} className="mx-auto text-brand" />
              <p className="mt-2 font-serif text-xl font-[600] text-ink">Alles geschafft!</p>
              {allDoneToday && <p className="mt-1 text-sm text-ink">{allDoneText}</p>}
            </div>
          )}

          {/* Steht an der Stelle von „Heute“: nach den Überfälligen, vor den späteren Gruppen */}
          {groups.length > 0 && allDoneToday && !groups.some((g) => g.id === 'überfällig') && <AllDoneLine>{allDoneText}</AllDoneLine>}

          {groups.map((g) => {
            // Farbmodus: eine Farbe je Kategorie für die ganze Gruppe – im Zeitplan und bei den Kategorie-Zeilen gleich
            // Die Farben gelten immer für die Abhak-Feier, als Fläche der Kategorie-Zeilen nur im Farbmodus
            const groupTints = categoryTints(byCategory(g.items, cats).flatMap((b) => (b.cat ? [b.cat.id] : [])), cats)
            const tints = colors ? groupTints : undefined
            const tintOf = (t: Todo) => (t.category ? groupTints.get(t.category) : undefined)
            // Ganzen Kategorie-Block (mit und ohne Uhrzeit) auf einen anderen Tag legen
            const move = (cat: CategoryInfo) => () => setMoving({ cat, items: g.items.filter((t) => t.category === cat.id) })
            return (
            <Fragment key={g.id}>
              <section>
                <GroupTitle
                  day={g.id === 'heute' ? today() : g.id === 'morgen' ? addDays(today(), 1) : undefined}
                  dayName={GROUP_LABELS[g.id]}
                  action={
                    g.id === 'überfällig' ? (
                      <button type="button" onClick={() => moveToToday(g.items)} className="flex h-10 items-center px-1 text-sm font-semibold text-brand">
                        {g.items.length === 1 ? 'Auf heute' : 'Alle auf heute'}
                      </button>
                    ) : (
                      // Dezent: nur eine kleine Textzeile rechts neben „Heute“
                      g.id === 'heute' &&
                      todayPoints &&
                      todayPoints.earned + todayPoints.open > 0 && (
                        <span className="text-xs text-muted">
                          {todayPoints.earned
                            ? `${todayPoints.earned} von ${pointsLabel(todayPoints.earned + todayPoints.open)}`
                            : `${pointsLabel(todayPoints.open)} möglich`}
                        </span>
                      )
                    )
                  }
                >
                  <span className={g.id === 'überfällig' ? 'text-warn' : ''}>{GROUP_LABELS[g.id]}</span>
                  <span className="font-normal">· {g.items.length}</span>
                </GroupTitle>
                {/* Zeitplan: To-dos mit Uhrzeit oben nach Tag und Uhrzeit; Kategorie-Zeile wie unten, aufeinanderfolgende derselben Kategorie teilen sich eine */}
                {g.items.some((t) => t.start) && (
                  <ul className="mb-2 overflow-hidden rounded-3xl bg-surface">
                    {g.items
                      .filter((t) => t.start)
                      .map((t, i, timed) => {
                        const cat = findCategory(cats, t.category)
                        const prev = i > 0 ? findCategory(cats, timed[i - 1].category) : undefined
                        // Neue Zeile, wenn die Kategorie wechselt; ohne Kategorie nach einer mit Kategorie: „Ohne Kategorie“, damit es nicht dazugehörig wirkt
                        const showCat = cat ? prev?.id !== cat.id : !!prev
                        // To-dos unter dieser Zeile: die folgenden derselben Kategorie (bzw. ohne)
                        const end = timed.findIndex((x, j) => j > i && findCategory(cats, x.category)?.id !== cat?.id)
                        const block = timed.slice(i, end < 0 ? undefined : end)
                        return (
                          <Fragment key={t.id}>
                            {showCat && <CategoryLine cat={cat} tint={cat && tints?.get(cat.id)} onMove={cat && move(cat)} onLongPress={selectBlock(block)} />}
                            <TodoRow {...rowProps(t)} group={g.id} timed hideCategory tint={tintOf(t)} />
                          </Fragment>
                        )
                      })}
                  </ul>
                )}
                {/* Zeitplan heute nicht eingehalten? Dezent unter dem Zeitplan: alle Uhrzeiten von heute auf einmal entfernen */}
                {g.id === 'heute' && g.items.some((t) => t.start) && (
                  <button
                    type="button"
                    onClick={() => clearTodayTimes(g.items)}
                    className="-mt-1 mb-1 flex h-10 items-center gap-1.5 px-1 text-xs text-muted transition hover:text-ink"
                  >
                    <TimerOff size={14} /> Uhrzeiten für heute entfernen
                  </button>
                )}
                {g.items.some((t) => !t.start) && (
                <ul className="overflow-hidden rounded-3xl bg-surface">
                  {byCategory(g.items.filter((t) => !t.start), cats).map((b) => {
                    // Farbmodus: nur die Kategorie-Zwischenzeile bekommt einen Pastellton, die To-dos bleiben farblos
                    const tint = b.cat ? tints?.get(b.cat.id) : undefined
                    return [
                      b.cat && <CategoryLine key={`cat-${b.cat.id}`} cat={b.cat} tint={tint} onMove={move(b.cat)} onLongPress={selectBlock(b.items)} />,
                      ...b.items.map((t) => <TodoRow key={t.id} {...rowProps(t)} group={g.id} hideCategory tint={tintOf(t)} />),
                    ]
                  })}
                </ul>
                )}
                {/* Dezent unter der Gruppe: freie Zeit am Tag – Heute/Morgen immer, sonst der erste Tag mit Uhrzeit */}
                {(() => {
                  const day = g.id === 'heute' ? today() : g.id === 'morgen' ? addDays(today(), 1) : g.id !== 'überfällig' ? g.items.find((t) => t.start)?.due : undefined
                  if (!day) return null
                  const prefix = g.id === 'heute' || g.id === 'morgen' ? undefined : dayLabel(day).replace(/^am /, '')
                  return <GapHint todos={todos.filter((t) => !t.aside)} day={day} prefix={prefix} onOpen={() => setGapsDay(day)} />
                })()}
              </section>
              {g.id === 'überfällig' && allDoneToday && <AllDoneLine>{allDoneText}</AllDoneLine>}
            </Fragment>
            )
          })}

          {planned.length > 0 && (
            <section>
              <SectionTitle>
                <button type="button" onClick={() => setShowPlanned(!showPlanned)} className="flex h-10 items-center gap-1">
                  Geplant · {planned.length}
                  <ChevronDown size={16} className={`transition ${showPlanned ? 'rotate-180' : ''}`} />
                </button>
              </SectionTitle>
              {showPlanned && (
                <>
                  <ul className="overflow-hidden rounded-3xl bg-surface/60">
                    {planned.map((t) => (
                      <TodoRow key={t.id} {...rowProps(t)} planned />
                    ))}
                  </ul>
                  <p className="mt-2 px-1 text-xs text-muted">Wiederkehrende To-dos erscheinen erst kurz vor dem Termin in der Liste.</p>
                </>
              )}
            </section>
          )}

          {done.length > 0 && (
            <section>
              <SectionTitle
                action={
                  showDone && (
                    <button
                      type="button"
                      onClick={() => db.todos.bulkUpdate(done.map((t) => ({ key: t.id, changes: { archived: true } })))}
                      className="h-10 px-1 text-sm font-semibold text-brand"
                    >
                      Entfernen
                    </button>
                  )
                }
              >
                <button type="button" onClick={() => setShowDone(!showDone)} className="flex h-10 items-center gap-1">
                  Erledigt · {done.length}
                  <ChevronDown size={16} className={`transition ${showDone ? 'rotate-180' : ''}`} />
                </button>
              </SectionTitle>
              {showDone && (
                <ul className="overflow-hidden rounded-3xl bg-surface/60">
                  {done.map((t) => (
                    <TodoRow key={t.id} {...rowProps(t)} />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {asideOpen && <AsideDrawer items={aside} onEdit={setEditing} onClose={() => setAsideOpen(false)} />}
      {gapsDay && <GapsSheet day={gapsDay} onNew={setEditing} onClose={() => setGapsDay(null)} />}
      {editing && <TodoEditor todo={editing} onClose={() => setEditing(null)} />}
      {moving && <MoveBlock cat={moving.cat} items={moving.items} onClose={() => setMoving(null)} />}
    </>
  )
}

function TodoRow({
  todo,
  group,
  planned,
  hideCategory,
  timed,
  tint,
  goal,
  onEdit,
  selected,
  onSelect,
  onLongPress,
}: {
  todo: Todo
  /** Langes Drücken: startet die Auswahl bzw. beendet sie im Auswahlmodus */
  onLongPress: () => void
  /** Im Auswahlmodus: ob die Zeile gewählt ist (undefined = kein Auswahlmodus) */
  selected?: boolean
  /** Langes Drücken startet die Auswahl, im Auswahlmodus wählt jedes Antippen an/ab */
  onSelect: () => void
  /** Titel des verknüpften Ziels – dezent als Symbol */
  goal?: string
  group?: GroupId
  planned?: boolean
  /** Farbe der Kategorie in dieser Gruppe (für die Abhak-Feier, gleich wie die Kategorie-Zeile im Farbmodus) */
  tint?: string
  /** In den Zeitgruppen steht die Kategorie einmal als Zwischenüberschrift, nicht an jedem To-do */
  hideCategory?: boolean
  /** Im Zeitplan: Höhe wächst mit der Dauer */
  timed?: boolean
  onEdit: () => void
}) {
  const cats = useCategories()
  // Sonst (Geplant, Erledigt) nur das Symbol der Kategorie, dezent vor dem Titel – keine Plakette.
  const catEmoji = hideCategory ? undefined : findCategory(cats, todo.category)?.emoji
  const extra = timed ? timedExtra(todo) : 0
  const points = usePointsSettings().enabled
  const level = todo.level
  const { check, pendingColor } = useCheckTodo(cats)
  const pending = pendingColor(todo.id)
  const checked = todo.done || !!pending
  const overdue = group === 'überfällig'
  // In der Gruppe „Heute“ ist das Datum überflüssig (dort nur die Uhrzeit), sonst „Fr · 9:00–11:00“, „bis Sonntag“ bzw. „seit 3. Nov.“
  const time = timeLabel(todo)
  const label = planned && todo.due
    ? `am ${formatDate(todo.due)}`
    : !todo.due || todo.done
      ? undefined
      : overdue
        ? `seit ${formatDate(todo.due)}`
        : group === 'heute' || group === 'morgen'
          ? time
          : isFixed(todo)
            ? [dayLabel(todo.due), time].filter(Boolean).join(' · ')
            : `bis ${relativeDate(todo.due)}`
  // Läuft das Zeitfenster gerade, wird die Uhrzeit dezent hervorgehoben
  const now = group === 'heute' && !todo.done && isNow(todo)
  const title = planned ? `Erscheint ab ${formatDate(visibleFrom(todo))}` : undefined
  const [noteOpen, setNoteOpen] = useState(false)
  const selecting = selected !== undefined
  const press = useLongPress(onLongPress, 450)

  return (
    <li
      {...press.handlers}
      className={`flex border-b border-line/70 pr-4 transition-colors select-none last:border-0 [-webkit-touch-callout:none] ${extra ? 'items-stretch' : 'items-center'} ${selected ? 'bg-bg' : ''}`}
      style={extra ? { minHeight: timedHeight(extra) } : undefined}
    >
      {selecting ? (
        <button type="button" aria-label={selected ? 'Abwählen' : 'Auswählen'} aria-pressed={selected} onClick={() => !press.consumed() && onSelect()} className="grid min-h-14 w-14 shrink-0 place-items-center self-start">
          <SelectMark on={selected} />
        </button>
      ) : (
        <button
          type="button"
          aria-label={todo.done ? 'Als offen markieren' : 'Erledigt'}
          onClick={(e) => !press.consumed() && check(todo, e.currentTarget, tint)}
          className="grid min-h-14 w-14 shrink-0 place-items-center self-start"
        >
          <CheckCircle checked={checked} color={pending} />
        </button>
      )}
      {/* Hohe Blöcke: Inhalt oben, die ganze Fläche bleibt antippbar */}
      <button
        type="button"
        // Der Klick nach dem langen Drücken soll die gerade gestartete Auswahl nicht gleich wieder aufheben
        onClick={() => !press.consumed() && (selecting ? onSelect() : onEdit())}
        className={`flex min-h-14 min-w-0 flex-1 touch-manipulation gap-3 py-2 text-left ${extra ? 'items-start pt-2.5' : 'items-center'}`}
      >
        <span className={`min-w-0 flex-1 text-[15px] transition-colors ${checked ? 'text-muted line-through' : 'font-medium'}`}>
          {catEmoji && <SymbolIcon value={catEmoji} size={15} className="mr-1.5 -mt-0.5 inline-block text-brand" />}
          {todo.title}
        </span>
        {todo.signal && !todo.done && <Signal size={14} className="shrink-0 text-muted" aria-label="Signal"><title>Signal</title></Signal>}
        {goal && <Target size={14} className="shrink-0 text-muted" aria-label={`Ziel: ${goal}`}><title>{`Ziel: ${goal}`}</title></Target>}
        {todo.repeat && !todo.done && <RepeatIcon size={14} className="shrink-0 text-muted" aria-label={todo.due ? repeatLabel(todo.repeat, todo.due) : 'Wiederkehrend'} />}
        {label && (
          <span title={title} className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${overdue ? 'bg-warn-soft text-warn' : now ? 'bg-sand text-ink' : 'bg-bg text-muted'}`}>{label}</span>
        )}
        {points && level && todo.done && <span className="shrink-0 text-xs font-medium text-muted">+{LEVEL_POINTS[level]}</span>}
      </button>
      {/* Notiz-Symbol nur, wenn es eine Notiz gibt – angelegt wird sie im Editor */}
      {todo.note && !selecting && <NoteButton has label={todo.title} onClick={() => setNoteOpen(true)} className={`-mr-2 ml-1 ${extra ? 'mt-2' : ''}`} />}
      {points && level && !todo.done && !selecting && (
        <button
          type="button"
          aria-label={`Stufe ${levelInfo(level).label} (${pointsLabel(LEVEL_POINTS[level])}) – antippen zum Ändern`}
          title={`${levelInfo(level).label} · ${pointsLabel(LEVEL_POINTS[level])}`}
          onClick={() => db.todos.update(todo.id, { level: nextLevel(level) })}
          className={`-mr-2 ml-1 grid size-10 shrink-0 place-items-center rounded-full transition active:scale-90 ${extra ? 'mt-2' : ''}`}
        >
          <LevelDots level={level} />
        </button>
      )}
      {noteOpen && <NoteSheet title="Notiz" about={todo.title} value={todo.note} onSave={(note) => db.todos.update(todo.id, { note })} onClose={() => setNoteOpen(false)} />}
    </li>
  )
}

/** Überschrift einer Zeitgruppe; bei Heute/Morgen (`day`) mit Notiz-Symbol und der Tagesnotiz darunter. */
function GroupTitle({ day, dayName, action, children }: { day?: string; dayName: string; action?: ReactNode; children: ReactNode }) {
  const note = useDayNote(day)
  const [open, setOpen] = useState(false)
  return (
    <>
      <SectionTitle action={action}>
        {children}
        {day && <NoteButton has={!!note} label={dayName} onClick={() => setOpen(true)} className="-my-2 -ml-2" />}
      </SectionTitle>
      {note && <DayNoteText note={note} onOpen={() => setOpen(true)} />}
      {open && day && (
        <NoteSheet
          title={`Notiz für ${dayName}`}
          about={formatDate(day)}
          value={note?.text}
          withTitle
          titleValue={note?.title}
          onSave={(text, title) => saveDayNote(day, text, title)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

/** Kategorie-Zwischenzeile in den Zeitgruppen; im Farbmodus mit Pastellton. Ohne Kategorie: schlichte Zeile „Ohne Kategorie“. */
export function CategoryLine({ cat, tint, onMove, onLongPress }: { cat?: CategoryInfo; tint?: string; onMove?: () => void; /** Alle To-dos darunter auswählen */ onLongPress?: () => void }) {
  const press = useLongPress(onLongPress ?? (() => {}), 450)
  return (
    <li
      {...(onLongPress ? press.handlers : {})}
      className={`flex items-center select-none [-webkit-touch-callout:none] gap-1.5 px-4 text-xs font-semibold ${tint ? `${tint} py-2 text-ink` : 'pt-3 pb-1 text-muted'} ${onMove ? 'pr-1' : ''}`}>
      {cat && <SymbolIcon value={cat.emoji} size={14} className="shrink-0 text-brand" />}
      <span className="min-w-0 flex-1 truncate">{cat ? cat.name : 'Ohne Kategorie'}</span>
      {/* Dezent rechts: ganzen Block verschieben; negativer Rand hält die Zeile flach, die Tippfläche bleibt 40px */}
      {onMove && (
        <button type="button" onClick={() => !press.consumed() && onMove()} aria-label={`${cat?.name} auf einen anderen Tag verschieben`} title="Block verschieben" className="-my-3 grid size-10 shrink-0 place-items-center rounded-full text-muted transition active:scale-90">
          <CalendarArrowRight size={16} />
        </button>
      )}
    </li>
  )
}

/** Zeitplan: bis unter 2 Std. Standardhöhe, jede weitere volle Stunde eine halbe Zeile mehr, höchstens ab 4 Std. (Anzahl halber Zeilen) */
export const timedExtra = (t: Pick<Todo, 'start' | 'end'>) => Math.min(Math.max(Math.floor(durationMin(t) / 60) - 1, 0), 3)
/** Mindesthöhe einer Zeitplan-Zeile in px */
export const timedHeight = (extra: number) => 56 + extra * 28

/** Dauer in Minuten aus „HH:MM“-Beginn und -Ende (ohne Ende: 0) */
function durationMin({ start, end }: Pick<Todo, 'start' | 'end'>) {
  if (!start || !end) return 0
  const min = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
  return min(end) - min(start)
}

/** Kleiner Abschluss-Text, wenn alle To-dos für heute abgehakt sind */
function AllDoneLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 px-1 text-sm text-muted">
      <CircleCheck size={16} className="shrink-0 text-brand" />
      <span>
        <span className="font-semibold text-ink">Alles geschafft!</span> {children}
      </span>
    </p>
  )
}

/**
 * To-dos einer Zeitgruppe nach Kategorie bündeln: zuerst die ohne Kategorie (ohne Überschrift),
 * dann je Kategorie in der Reihenfolge der Kategorien. Innerhalb bleibt die Sortierung (Datum, Uhrzeit) erhalten.
 */
function byCategory(items: Todo[], cats: CategoryInfo[]) {
  const loose = items.filter((t) => !findCategory(cats, t.category))
  return [
    ...(loose.length ? [{ cat: undefined, items: loose }] : []),
    ...cats.map((cat) => ({ cat, items: items.filter((t) => t.category === cat.id) })).filter((b) => b.items.length > 0),
  ]
}

type Draft = Partial<Todo> & { title: string }

/** „HH:MM“ plus eine Stunde, höchstens bis 23 Uhr */
const plusHour = (time: string) => `${String(Math.min(+time.slice(0, 2) + 1, 23)).padStart(2, '0')}${time.slice(2)}`

/** Aktuelle Uhrzeit auf 5 Minuten aufgerundet, höchstens 23:55 */
function nowRounded() {
  const d = new Date()
  const mins = Math.min(Math.ceil((d.getHours() * 60 + d.getMinutes()) / 5) * 5, 23 * 60 + 55)
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
}

function TodoEditor({ todo, onClose }: { todo: Draft; onClose: () => void }) {
  const [title, setTitle] = useState(todo.title)
  const [due, setDue] = useState(todo.due)
  const [category, setCategory] = useState(todo.category)
  const [goal, setGoal] = useState(todo.goal)
  const [level, setLevel] = useState<Level | undefined>(todo.level)
  const [signal, setSignal] = useState(!!todo.signal)
  const [repeat, setRepeat] = useState<Repeat | undefined>(todo.repeat)
  const [note, setNote] = useState(todo.note ?? '')
  // Notizfeld erst auf Wunsch zeigen (dezenter Link), außer es gibt schon eine Notiz
  const [showNote, setShowNote] = useState(!!todo.note)
  // Fester Tag (Kalender) vs. Zeitraum: eigenes Datum und „Heute“ sind fest, die anderen Zeiträume nicht
  const [fixed, setFixed] = useState(() => (todo.id ? isFixed(todo) : !!todo.fixed))
  // Optionales Zeitfenster, nur bei festem Tag (z. B. Lerntag: 9:00–11:00 Kapitel 3)
  const [start, setStart] = useState(todo.start ?? '')
  const [end, setEnd] = useState(todo.end ?? '')
  const endInvalid = !!start && !!end && end <= start
  // Offene Uhr (Zifferblatt-Sheet) für Beginn oder Ende
  const [clock, setClock] = useState<'start' | 'end' | null>(null)
  // Vorschlag für den Beginn: direkt im Anschluss an das späteste To-do mit Uhrzeit am selben Tag (ohne Ende: eine Stunde nach dessen Beginn)
  const nextFree = useLiveQuery(async () => {
    if (!due) return undefined
    const sameDay = (await db.todos.toArray()).filter((t) => t.due === due && t.start && !t.archived && t.id !== todo.id)
    const ends = sameDay.map((t) => t.end ?? plusHour(t.start!))
    // Heute nie in die Vergangenheit: frühestens jetzt, aufgerundet auf 5 Minuten
    if (due === today()) ends.push(nowRounded())
    return ends.sort().at(-1)
  }, [due, todo.id])
  const points = usePointsSettings().enabled

  // Wiederholung braucht einen Tag – ohne Datum wird heute vorgeschlagen.
  const chooseRepeat = (r: Repeat | undefined) => {
    setRepeat(r)
    if (r && !due) setDue(today())
  }
  const changeDue = (d: string | undefined) => {
    setDue(d)
    if (!d) setRepeat(undefined)
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    // „#Masterprojekt“ im Titel legt die Kategorie bei Bedarf an
    const { title: clean, category: hashtag } = extractHashtag(title)
    if (!clean) return
    const cat = (hashtag && (await createCategory(hashtag))) || category
    const rep = due ? repeat : undefined
    // Ankertag nur neu setzen, wenn sich das Datum geändert hat (sonst wird der 31. nach dem April zum 30.)
    const repeatDay = rep && due ? (due === todo.due && todo.repeatDay ? todo.repeatDay : fromISO(due).getDate()) : undefined
    const timed = !!due && (fixed || !!rep) && !!start
    const times = { start: timed ? start : undefined, end: timed && end && !endInvalid ? end : undefined }
    // Datum im Editor geändert = die Serie bewusst verlegt, der ursprüngliche Termin aus „Block verschieben“ gilt nicht mehr
    const moved = due === todo.due ? {} : { movedFrom: undefined }
    // Uhrzeit im Editor geändert = gilt jetzt auch für die Serie; die gemerkte (nach „Uhrzeiten für heute entfernen“) verfällt
    const series = (times.start ?? '') !== (todo.start ?? '') ? { seriesStart: undefined, seriesEnd: undefined } : {}
    // Beiseitegelegt und wieder ein Datum gewählt = zurückgeholt
    const data = { aside: todo.aside && !due ? true : undefined, title: clean, due, fixed: due ? fixed : undefined, ...times, category: cat, goal, level: points ? level : todo.level, signal: signal || undefined, repeat: rep, repeatDay, note: note.trim() || undefined, ...moved, ...series }
    if (todo.id) await db.todos.update(todo.id, data)
    else await db.todos.add({ ...data, id: newId(), done: false, createdAt: Date.now() } as Todo)
    onClose()
  }

  // Offenes wiederkehrendes To-do: erst fragen, ob nur dieser Termin wegfällt oder die ganze Serie
  const recurring = !!todo.id && !!todo.repeat && !!todo.due && !todo.done
  const [askDelete, setAskDelete] = useState(false)
  // „morgen“, „am Freitag“, „am 4. Jan.“
  const nextWhen = recurring ? dayLabel(nextDueOf(todo as Todo)).replace(/^(Heute|Morgen)$/, (m) => m.toLowerCase()) : ''
  const remove = async () => {
    if (recurring && !askDelete) return setAskDelete(true)
    if (todo.id) await db.todos.delete(todo.id)
    onClose()
  }
  const skip = async () => {
    await skipTodo(todo as Todo)
    toast(`Übersprungen – nächster Termin ${nextWhen}`)
    onClose()
  }

  return (
    <>
    <Sheet open onClose={onClose} title={todo.id ? 'To-do bearbeiten' : 'Neues To-do'}>
      <form onSubmit={save} className="space-y-5 pt-1 pb-2">
        <Field label="Was ist zu tun?">
          <div className="flex items-center gap-2">
            <input autoFocus={!todo.id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Steuererklärung abschicken" className={inputClass} />
            {/* Dezent: als wichtig markieren – erscheint dann auch im Signal-Modus */}
            <button
              type="button"
              aria-pressed={signal}
              aria-label={signal ? 'Signal entfernen' : 'Als Signal markieren (wichtig)'}
              title={signal ? 'Signal – wichtig' : 'Als Signal markieren'}
              onClick={() => setSignal(!signal)}
              className={`grid size-11 shrink-0 place-items-center transition active:scale-90 ${signal ? 'text-brand' : 'text-muted/70'}`}
            >
              <Signal size={22} strokeWidth={signal ? 2.75 : 1.75} />
            </button>
          </div>
        </Field>

        <div className="space-y-2">
          <span className="block text-sm font-semibold">Zeitraum</span>
          <Chips
            // Fester Tag: nur Heute/Morgen markieren, sonst ein eigenes Datum; Zeitraum: nur die Zeiträume (heute bleibt immer „Heute“)
            value={due === today() ? 'heute' : horizonOf(due, due ? fixed : false)}
            options={HORIZONS}
            onChange={(id) => {
              const h = HORIZONS.find((x) => x.id === id)!
              changeDue(h.due())
              setFixed(!!h.fixed)
            }}
          />
          <input
            type="date"
            aria-label="Eigenes Datum"
            value={due ?? ''}
            // Wer das Datumsfeld benutzt, meint einen konkreten Tag – auch wenn das Datum gleich bleibt (dann gibt es kein onChange)
            onFocus={() => due && setFixed(true)}
            onChange={(e) => {
              changeDue(e.target.value || undefined)
              setFixed(!!e.target.value)
            }}
            className={inputClass}
          />
          <p className="text-xs text-muted">{due ? (fixed || repeat ? `${dayLabel(due).replace(/^am/, 'Am')} – steht im Kalender` : `Fällig bis ${relativeDate(due)}`) : 'Ohne Termin – oder eigenes Datum wählen'}</p>
        </div>

        {due && (fixed || repeat) && (
          <div className="space-y-2">
            <span className="flex items-center justify-between text-sm font-semibold">
              Uhrzeit <span className="font-normal text-muted">optional</span>
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <span className="block px-1 text-xs text-muted">Von</span>
                <button type="button" onClick={() => setClock('start')} className={`${inputClass} text-left ${start ? '' : 'text-muted'}`}>
                  {start || '–:–'}
                </button>
              </div>
              <div className="space-y-1">
                <span className="block px-1 text-xs text-muted">Bis</span>
                <button type="button" disabled={!start} onClick={() => setClock('end')} className={`${inputClass} text-left disabled:opacity-40 ${end ? '' : 'text-muted'}`}>
                  {end || '–:–'}
                </button>
              </div>
            </div>
            {endInvalid ? (
              <p className="text-xs text-warn">Das Ende liegt vor dem Beginn – es wird nicht gespeichert.</p>
            ) : (
              (start || end) && (
                <button
                  type="button"
                  onClick={() => {
                    setStart('')
                    setEnd('')
                  }}
                  className="h-8 px-1 text-xs text-muted"
                >
                  Ohne Uhrzeit
                </button>
              )
            )}
          </div>
        )}

        <div className="space-y-2">
          <span className="block text-sm font-semibold">Wiederholen</span>
          <Chips
            value={repeat ?? ''}
            options={[{ id: '', label: 'Nie' }, ...REPEATS]}
            onChange={(id) => chooseRepeat((id || undefined) as Repeat | undefined)}
          />
          <p className="text-xs text-muted">
            {repeat && due ? `${repeatLabel(repeat, due)} – nach dem Abhaken kommt das nächste To-do` : 'Tag oben wählen, dann den Rhythmus'}
          </p>
        </div>

        <div>
          <div className="mb-1.5">
            <GoalsHeading trailing="optional">Ziel</GoalsHeading>
          </div>
          <GoalPicker
            value={goal}
            onChange={(g) => {
              setGoal(g?.id)
              // Die Kategorie des Ziels wird die des To-dos (lässt sich danach noch ändern)
              if (g?.category) setCategory(g.category)
            }}
          />
        </div>

        <div>
          <span className="mb-1.5 block text-sm font-semibold">Kategorie</span>
          <CategoryPicker value={category} onChange={(id) => setCategory(id)} />
        </div>

        {points && (
          <div className="space-y-2">
            <span className="block text-sm font-semibold">Punkte</span>
            <LevelPicker value={level} onChange={setLevel} />
            <p className="text-xs text-muted">{level ? pointsLabel(LEVEL_POINTS[level]) : 'Keine Punkte für dieses To-do'}</p>
          </div>
        )}

        {showNote ? (
          <Field label="Notiz">
            <textarea
              autoFocus={!todo.note}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="Details, Links, Gedanken …"
              className={`${fieldClass} block w-full resize-none py-3`}
            />
          </Field>
        ) : (
          <button type="button" onClick={() => setShowNote(true)} className="-my-2 flex h-10 items-center gap-1.5 px-1 text-sm text-muted">
            <StickyNote size={15} strokeWidth={1.75} /> Notiz hinzufügen
          </button>
        )}

        {askDelete ? (
          <div className="space-y-2 rounded-3xl bg-bg p-4">
            <p className="text-sm font-semibold">Wiederkehrendes To-do löschen?</p>
            <p className="text-xs text-muted">
              {todo.repeat && todo.due && repeatLabel(todo.repeat, todo.due)}. Beim Überspringen kommt der nächste Termin {nextWhen}, ohne dass dieser als erledigt zählt.
            </p>
            <Button variant="secondary" onClick={skip} className="w-full">
              Nur diesen Termin überspringen
            </Button>
            <Button variant="ghost" onClick={remove} className="w-full text-warn">
              Serie beenden
            </Button>
            <Button variant="ghost" onClick={() => setAskDelete(false)} className="w-full">
              Abbrechen
            </Button>
          </div>
        ) : (
          <div className="flex gap-2 pt-1">
            {todo.id && (
              <Button variant="ghost" onClick={remove} className="text-warn">
                Löschen
              </Button>
            )}
            <Button type="submit" disabled={!title.trim()} className="flex-1">
              {todo.id ? 'Speichern' : 'Hinzufügen'}
            </Button>
          </div>
        )}
        {/* Gerade ehrlicherweise nicht vor, aber auch nicht löschen: beiseitelegen bzw. zurückholen */}
        {todo.id && !todo.done && !askDelete && (
          <button
            type="button"
            onClick={async () => {
              await setAside([todo as Todo], !todo.aside)
              onClose()
            }}
            className="mx-auto -mt-2 flex h-10 items-center gap-1.5 px-3 text-sm text-muted"
          >
            {todo.aside ? <><Undo2 size={14} /> Zurückholen</> : <><CirclePause size={14} /> Beiseitelegen</>}
          </button>
        )}
        {/* Versehentlich abgehakt? Dezent unter den Buttons wieder öffnen (entfernt auch ein offenes Folge-To-do) */}
        {todo.id && todo.done && (
          <button
            type="button"
            onClick={async () => {
              await toggleTodo(todo as Todo)
              onClose()
            }}
            className="mx-auto flex h-10 items-center gap-1.5 px-3 text-sm text-muted"
          >
            <RotateCcw size={14} /> Wieder öffnen
          </button>
        )}
      </form>
    </Sheet>
    {clock && (
      <TimePicker
        title={clock === 'start' ? 'Beginn' : 'Ende'}
        // Ende startet eine Stunde nach dem Beginn
        value={clock === 'start' ? start || nextFree || '' : end || (start && plusHour(start))}
        onChange={clock === 'start' ? setStart : setEnd}
        onClose={() => setClock(null)}
      />
    )}
    </>
  )
}

/** Leiste über der Liste im Signal-Modus: wie die Filter-Leiste, mit X zum Aufheben. */
function SignalBar({ count, onClear }: { count: number; onClear: () => void }) {
  return (
    <div className="mx-5 mt-2 flex items-center gap-1 rounded-full bg-sand pl-4">
      <span className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-sm text-ink">
        <Signal size={15} className="shrink-0 text-brand" />
        <span className="truncate">
          <span className="font-semibold">Nur Wichtiges</span> · {count} {count === 1 ? 'To-do' : 'To-dos'}
        </span>
      </span>
      <button type="button" onClick={onClear} aria-label="Alle To-dos zeigen" title="Alle To-dos zeigen" className="grid size-10 shrink-0 place-items-center rounded-full text-ink transition active:scale-90">
        <X size={17} />
      </button>
    </div>
  )
}

/**
 * To-dos beiseitelegen bzw. zurückholen (mit kurzer Bestätigung).
 * Beiseitegelegte haben kein Datum und keine Uhrzeit mehr, sind also nie überfällig. Wiederkehrende behalten den Rhythmus
 * und starten beim Zurückholen heute neu; alle anderen kommen ohne Termin zurück.
 */
async function setAside(items: Todo[], aside: boolean) {
  if (!items.length) return
  const t = today()
  await db.todos.bulkUpdate(
    items.map((x) => ({
      key: x.id,
      changes: aside
        ? { aside: true, due: undefined, fixed: undefined, start: undefined, end: undefined, movedFrom: undefined, seriesStart: undefined, seriesEnd: undefined }
        : { aside: undefined, ...(x.repeat && { due: t, fixed: true, repeatDay: fromISO(t).getDate() }) },
    })),
  )
  const n = items.length
  toast(aside ? (n === 1 ? 'Beiseitegelegt' : `${n} To-dos beiseitegelegt`) : n === 1 ? 'Zurückgeholt' : `${n} To-dos zurückgeholt`)
}

/** Auswahl-Markierung im Auswahlmodus – bewusst anders als der Abhak-Kreis (eckiger, gefüllt in `ink`), damit man es nicht mit „erledigt“ verwechselt */
function SelectMark({ on }: { on?: boolean }) {
  return (
    <span className={`grid size-6 shrink-0 place-items-center rounded-lg border-2 transition ${on ? 'border-ink bg-ink text-surface' : 'border-line bg-surface'}`}>
      {on && <Check size={14} strokeWidth={3} />}
    </span>
  )
}

/**
 * Kopf im Auswahlmodus: Anzahl, alle auswählen und die Aktionen – in der Liste Beiseitelegen, in der Seitenleiste Zurückholen – und Löschen.
 * Erledigte werden beim Löschen nur archiviert, damit die Punkte-Rückblicke stimmen.
 */
function SelectionBar({
  selected,
  selectable,
  onChange,
  onDone,
  restore,
}: {
  selected: Set<string>
  selectable: Todo[]
  onChange: (s: Set<string>) => void
  onDone: () => void
  /** In der Seitenleiste: Zurückholen statt Beiseitelegen */
  restore?: boolean
}) {
  // Gewählte, die noch zu sehen sind (z. B. nach dem Einklappen eines Abschnitts zählen sie nicht mehr)
  const chosen = selectable.filter((t) => selected.has(t.id))
  const all = selectable.length > 0 && chosen.length === selectable.length
  const open = chosen.filter((t) => !t.done)

  // Escape (am Rechner) beendet die Auswahl
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      onDone()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onDone])

  const toggleAside = async () => {
    await setAside(open, !restore)
    onDone()
  }
  const remove = async () => {
    const n = chosen.length
    const recurring = open.some((t) => t.repeat)
    const msg = `${n === 1 ? 'Ein To-do' : `${n} To-dos`} löschen?${recurring ? ' Wiederkehrende enden damit.' : ''}`
    if (!(await confirmDialog(msg, 'Löschen'))) return
    const done = chosen.filter((t) => t.done)
    await db.transaction('rw', db.todos, async () => {
      await db.todos.bulkDelete(open.map((t) => t.id))
      await db.todos.bulkUpdate(done.map((t) => ({ key: t.id, changes: { archived: true } })))
    })
    toast(n === 1 ? 'Gelöscht' : `${n} To-dos gelöscht`)
    onDone()
  }

  return (
    <div className="space-y-2 px-3 pt-2 pb-3">
      <div className="flex items-center gap-1">
        <button type="button" onClick={onDone} aria-label="Auswahl beenden" title="Auswahl beenden" className="grid size-10 shrink-0 place-items-center rounded-full text-muted transition active:scale-90">
          <X size={20} />
        </button>
        <span className="min-w-0 flex-1 truncate font-serif text-xl font-[600]">{chosen.length} ausgewählt</span>
        <button
          type="button"
          onClick={() => onChange(all ? new Set() : new Set(selectable.map((t) => t.id)))}
          className="flex h-10 shrink-0 items-center px-2 text-sm font-semibold text-brand"
        >
          {all ? 'Keine auswählen' : 'Alle auswählen'}
        </button>
      </div>
      <div className="flex gap-2 px-1">
        <button
          type="button"
          disabled={!open.length}
          onClick={toggleAside}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-surface text-[15px] font-semibold text-ink transition active:scale-[.98] disabled:opacity-40"
        >
          {restore ? <Undo2 size={17} className="text-brand" /> : <CirclePause size={17} className="text-brand" />}
          {restore ? 'Zurückholen' : 'Beiseitelegen'}
        </button>
        <button
          type="button"
          disabled={!chosen.length}
          onClick={remove}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-surface text-[15px] font-semibold text-warn transition active:scale-[.98] disabled:opacity-40"
        >
          <Trash2 size={17} /> Löschen
        </button>
      </div>
    </div>
  )
}

/**
 * Seitenleiste von rechts mit den beiseitegelegten To-dos. Antippen öffnet das To-do,
 * langes Drücken startet die Auswahl zum Zurückholen oder Löschen.
 */
function AsideDrawer({ items, onEdit, onClose }: { items: Todo[]; onEdit: (t: Todo) => void; onClose: () => void }) {
  const [selected, setSelected] = useState<Set<string> | null>(null)
  // Alles zurückgeholt oder gelöscht → Leiste schließt sich (leer geöffnet bleibt sie offen und sagt das)
  const [hadItems, setHadItems] = useState(items.length > 0)
  useEffect(() => {
    if (items.length) setHadItems(true)
    else if (hadItems) onClose()
  }, [items.length, hadItems, onClose])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/25 backdrop-blur-[2px] animate-[fade-in_.2s_ease-out]" onClick={onClose} />
      <aside
        role="dialog"
        aria-label="Beiseitegelegt"
        className="absolute inset-y-0 right-0 flex w-[min(22rem,88vw)] flex-col bg-bg pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] animate-[drawer-in_.28s_cubic-bezier(.2,.9,.3,1)]"
      >
        {selected ? (
          <div className="border-b border-line">
            <SelectionBar selected={selected} selectable={items} onChange={setSelected} onDone={() => setSelected(null)} restore />
          </div>
        ) : (
          <div className="flex items-center gap-2 px-5 pt-5 pb-1">
            <h2 className="min-w-0 flex-1 font-serif text-2xl leading-[1.1] font-[600]">Beiseitegelegt</h2>
            <button type="button" onClick={onClose} aria-label="Schließen" className="-mr-2 grid size-10 shrink-0 place-items-center rounded-full text-muted transition active:scale-90">
              <X size={20} />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-6">
          {!selected && (
            <p className="px-1 pb-3 text-xs text-muted">
              {items.length ? 'Gerade nicht dran – ohne Datum, nie zu spät. Lang drücken zum Zurückholen.' : 'Nichts beiseitegelegt. To-dos, die gerade nicht dran sind, lang drücken und beiseitelegen.'}
            </p>
          )}
          <ul className="overflow-hidden rounded-3xl bg-surface empty:hidden">
            {items.map((t) => (
              <TodoRow
                key={t.id}
                todo={t}
                onEdit={() => onEdit(t)}
                selected={selected ? selected.has(t.id) : undefined}
                onLongPress={() => setSelected(!selected ? new Set([t.id]) : selected.has(t.id) ? null : new Set(selected).add(t.id))}
                onSelect={() =>
                  setSelected((cur) => {
                    if (!cur) return new Set([t.id])
                    const next = new Set(cur)
                    if (next.has(t.id)) next.delete(t.id)
                    else next.add(t.id)
                    return next
                  })
                }
              />
            ))}
          </ul>
        </div>
      </aside>
    </div>
  )
}
