import { Fragment, useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarPlus, Upload, Pencil, Plus, X } from 'lucide-react'
import { db, newId, type Level, type TemplateTodo, type Todo, type TodoTemplate } from '../../lib/db'
import { addDays, formatDate, fromISO, today } from '../../lib/dates'
import { Button, CheckCircle, Chips, Field, IconButton, Sheet, inputClass } from '../../components/ui'
import { SymbolIcon } from '../../components/icons'
import { confirmDialog } from '../../components/Confirm'
import { toast } from '../../components/Toast'
import { CategoryPicker, categoryTints, createCategory, extractHashtag, findCategory, useCategories } from './categories'
import { timeLabel } from './horizons'
import { TimePicker } from '../../components/TimePicker'
import { LevelDots, LevelPicker } from './PointsUI'
import { CategoryLine, timedExtra, timedHeight } from './Todos'
import { LEVEL_POINTS, pointsLabel, usePointsSettings } from './points'
import { DayPicker, PlanList, onDay, useConflicts, useDayTodos, type PlanEntry, type Times } from './DayPlan'

/*
 * To-do-Vorlagen: einen Tag (z. B. letzten Montag) als Liste speichern und später auf einen beliebigen Tag laden.
 * Beim Laden lässt sich jedes To-do ab- oder zuschalten; Uhrzeiten werden wie beim Block-Verschieben auf Überschneidungen geprüft.
 */

const weekdayName = (iso: string) => fromISO(iso).toLocaleDateString('de-DE', { weekday: 'long' })

const strip = (t: Todo): TemplateTodo => ({ title: t.title, category: t.category, level: t.level, start: t.start, end: t.start ? t.end : undefined })

/** Vorlage im Editor; ohne id = neu angelegt */
type Draft = Pick<TodoTemplate, 'name' | 'items'> & { id?: string }

type View = { kind: 'list' } | { kind: 'save' } | { kind: 'apply'; template: TodoTemplate } | { kind: 'edit'; template: Draft }

export function TodoTemplatesSheet({ colors, onClose }: { colors?: boolean; onClose: () => void }) {
  const templates = useLiveQuery(() => db.todoTemplates.orderBy('name').toArray(), [])
  const [view, setView] = useState<View>({ kind: 'list' })
  const back = () => setView({ kind: 'list' })

  if (view.kind === 'save') return <SaveDay onClose={back} />
  if (view.kind === 'apply') return <ApplyTemplate template={view.template} onClose={back} onDone={onClose} />
  if (view.kind === 'edit') return <TemplateEditor template={view.template} colors={colors} onClose={back} />

  return (
    <Sheet open onClose={onClose} title="Vorlagen">
      <div className="space-y-3 pt-1 pb-2">
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setView({ kind: 'edit', template: { name: '', items: [] } })}>
            <Plus size={18} /> Neue Vorlage
          </Button>
          <Button variant="secondary" onClick={() => setView({ kind: 'save' })}>
            <CalendarPlus size={18} /> Tag speichern
          </Button>
        </div>

        {templates?.length === 0 && (
          <p className="py-6 text-center text-sm text-muted">
            Noch keine Vorlagen. Lege eine neu an oder speichere einen geplanten Tag – z. B. deinen Montag – und lade ihn nächste Woche wieder: dann nur noch hinzufügen oder weglassen, was anders ist.
          </p>
        )}

        <ul className="space-y-2">
          {templates?.map((t) => (
            <li key={t.id} className="flex items-center gap-3 rounded-3xl bg-bg p-3 pl-4">
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-serif text-[17px] font-[600]">{t.name}</h3>
                <p className="truncate text-sm text-muted">
                  {t.items.length} To-dos · {t.items.map((i) => i.title).join(', ')}
                </p>
              </div>
              <IconButton label={`${t.name} bearbeiten`} tone="danger" onClick={() => setView({ kind: 'edit', template: t })}>
                <Pencil size={17} />
              </IconButton>
              <Button variant="secondary" onClick={() => setView({ kind: 'apply', template: t })} disabled={t.items.length === 0}>
                <Upload size={18} /> Laden
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  )
}

const SOURCES = [
  { id: 'gestern', label: 'Gestern', due: () => addDays(today(), -1) },
  { id: 'heute', label: 'Heute', due: () => today() },
  { id: 'morgen', label: 'Morgen', due: () => addDays(today(), 1) },
] as const

/** Einen Tag als Vorlage speichern – auch erledigte (und schon entfernte) To-dos dieses Tages zählen */
function SaveDay({ onClose }: { onClose: () => void }) {
  const [day, setDay] = useState(today())
  const [name, setName] = useState<string | null>(null) // null = Wochentag als Name vorschlagen
  const todos = useLiveQuery(async () => (await db.todos.where('due').equals(day).toArray()).filter((t) => t.done || !t.aside).sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99') || a.createdAt - b.createdAt), [day])
  // Wiederkehrende kommen von selbst – standardmäßig nicht in die Vorlage
  const [skipped, setSkipped] = useState<Set<string> | null>(null)
  const off = skipped ?? new Set(todos?.filter((t) => t.repeat).map((t) => t.id))
  const chosen = todos?.filter((t) => !off.has(t.id)) ?? []
  const title = name ?? weekdayName(day)

  const toggle = (id: string) => {
    const next = new Set(off)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSkipped(next)
  }

  const save = async () => {
    if (!title.trim() || chosen.length === 0) return
    await db.todoTemplates.add({ id: newId(), name: title.trim(), items: chosen.map(strip), createdAt: Date.now() })
    toast(`Vorlage „${title.trim()}“ gespeichert`)
    onClose()
  }

  return (
    <Sheet open onClose={onClose} title="Tag als Vorlage">
      <div className="space-y-5 pt-1 pb-2">
        <div className="space-y-2">
          <span className="block text-sm font-semibold">Welcher Tag?</span>
          <Chips
            value={SOURCES.find((s) => s.due() === day)?.id}
            options={SOURCES}
            onChange={(id) => {
              setDay(SOURCES.find((s) => s.id === id)!.due())
              setSkipped(null)
            }}
          />
          <input
            type="date"
            aria-label="Eigenes Datum"
            value={day}
            onChange={(e) => {
              if (!e.target.value) return
              setDay(e.target.value)
              setSkipped(null)
            }}
            className={inputClass}
          />
        </div>

        <Field label="Name">
          <input value={title} onChange={(e) => setName(e.target.value)} placeholder="z. B. Montag" className={inputClass} />
        </Field>

        <div className="space-y-2">
          <span className="block text-sm font-semibold">To-dos am {formatDate(day)}</span>
          {todos?.length === 0 ? (
            <p className="rounded-3xl bg-bg px-4 py-5 text-center text-sm text-muted">An diesem Tag steht nichts.</p>
          ) : (
            <ul className="overflow-hidden rounded-3xl bg-bg">
              {todos?.map((t) => (
                <TemplateRow key={t.id} item={t} on={!off.has(t.id)} onToggle={() => toggle(t.id)} hint={t.repeat ? 'Wiederkehrend – kommt von selbst' : undefined} />
              ))}
            </ul>
          )}
        </div>

        <Button onClick={save} disabled={!title.trim() || chosen.length === 0} className="w-full">
          {chosen.length === 1 ? '1 To-do speichern' : `${chosen.length} To-dos speichern`}
        </Button>
      </div>
    </Sheet>
  )
}

/** Zeile mit Abhak-Kreis zum Mitnehmen/Weglassen, Kategorie-Symbol und Uhrzeit */
function TemplateRow({ item, on, onToggle, hint }: { item: TemplateTodo; on: boolean; onToggle: () => void; hint?: string }) {
  const cat = findCategory(useCategories(), item.category)
  const time = timeLabel(item)
  return (
    <li className="flex min-h-12 items-center gap-2 border-b border-line/70 py-1 pr-4 pl-1 last:border-0">
      <button type="button" onClick={onToggle} aria-label={on ? `${item.title} weglassen` : `${item.title} mitnehmen`} className="grid size-10 shrink-0 place-items-center">
        <CheckCircle checked={on} small />
      </button>
      <span className={`min-w-0 flex-1 text-[15px] ${on ? 'font-medium' : 'text-muted'}`}>
        {cat && <SymbolIcon value={cat.emoji} size={15} className="mr-1.5 -mt-0.5 inline-block text-brand" />}
        {item.title}
        {hint && <span className="block text-xs font-normal text-muted">{hint}</span>}
      </span>
      {time && <span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-muted">{time}</span>}
    </li>
  )
}

/** Vorlage auf einen Tag laden: einzelne To-dos weglassen, Uhrzeiten bei Überschneidung neu wählen */
function ApplyTemplate({ template, onClose, onDone }: { template: TodoTemplate; onClose: () => void; onDone: () => void }) {
  const [target, setTarget] = useState<string | undefined>(today())
  const cats = useCategories()
  const entries = useMemo<PlanEntry[]>(() => template.items.map((it, i) => ({ key: String(i), title: it.title, emoji: findCategory(cats, it.category)?.emoji })), [template, cats])
  const [times, setTimes] = useState<Record<string, Times>>(() => Object.fromEntries(template.items.map((it, i) => [String(i), { start: it.start, end: it.end }])))
  const dayTodos = useDayTodos(target)
  // Was am Zieltag schon (offen) steht, ist anfangs abgewählt – sonst doppelt
  const existing = useMemo(() => new Set(dayTodos?.map((t) => t.title.trim().toLowerCase())), [dayTodos])
  const isDup = (title: string) => existing.has(title.trim().toLowerCase())
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const selected = useMemo(() => new Set(entries.filter((e) => picked[e.key] ?? !isDup(e.title)).map((e) => e.key)), [entries, picked, existing])
  const conflicts = useConflicts(entries, times, dayTodos, selected)

  const apply = async () => {
    if (!target || conflicts.size || selected.size === 0) return
    const now = Date.now()
    await db.todos.bulkAdd(
      template.items
        .map((it, i) => ({ it, key: String(i) }))
        .filter(({ key }) => selected.has(key))
        .map(({ it, key }, n) => {
          const { start, end } = times[key]
          return { id: newId(), title: it.title, category: it.category, level: it.level, due: target, fixed: true, start, end: start ? end : undefined, done: false, createdAt: now + n } as Todo
        }),
    )
    toast(`${selected.size === 1 ? '1 To-do' : `${selected.size} To-dos`} ${onDay(target)} gelegt`)
    onDone()
  }

  return (
    <Sheet open onClose={onClose} title={`„${template.name}“ laden`}>
      <div className="space-y-5 pt-1 pb-2">
        <DayPicker label="Für welchen Tag?" value={target} onChange={setTarget} />

        <div className="space-y-2">
          <span className="flex items-center justify-between text-sm font-semibold">
            To-dos <span className="font-normal text-muted">{selected.size} von {entries.length}</span>
          </span>
          <PlanList
            entries={entries}
            times={times}
            onTimes={setTimes}
            conflicts={conflicts}
            selected={selected}
            onToggle={(key) => setPicked({ ...picked, [key]: !selected.has(key) })}
            note={(e) => (isDup(e.title) ? 'Steht an diesem Tag schon' : undefined)}
          />
          <p className="px-1 text-xs text-muted">
            {conflicts.size > 0 ? 'Tippe auf die markierte Uhrzeit, um eine neue zu wählen.' : 'Weglassen, was diesmal nicht ansteht – danach lässt sich alles wie gewohnt bearbeiten.'}
          </p>
        </div>

        <Button onClick={apply} disabled={!target || conflicts.size > 0 || selected.size === 0 || !dayTodos} className="w-full">
          <CalendarPlus size={18} /> {target ? `${selected.size === 1 ? '1 To-do' : `${selected.size} To-dos`} ${onDay(target)} legen` : 'Tag wählen'}
        </Button>
      </div>
    </Sheet>
  )
}

/** Vorlage neu anlegen oder bearbeiten: Name und die To-dos (der Tag wird erst beim Laden gewählt) */
function TemplateEditor({ template, colors, onClose }: { template: Draft; colors?: boolean; onClose: () => void }) {
  const [name, setName] = useState(template.name)
  const [items, setItems] = useState(template.items)
  const [draft, setDraft] = useState('')
  // Einstellungen für das nächste To-do: Kategorie und Punkte bleiben stehen (mehrere Putz-Aufgaben am Stück), die Uhrzeit nicht
  const [category, setCategory] = useState<string | undefined>()
  const [level, setLevel] = useState<Level | undefined>()
  const [time, setTime] = useState<Times>({})
  // Index des Eintrags im Detail-Sheet
  const [open, setOpen] = useState<number | null>(null)
  const points = usePointsSettings().enabled
  // Vorschlag für die nächste Uhrzeit: direkt im Anschluss an das späteste To-do mit Uhrzeit
  const nextFree = items.flatMap((it) => (it.start ? [it.end ?? plusHour(it.start)] : [])).sort().at(-1)

  const add = async (e?: FormEvent) => {
    e?.preventDefault()
    // „#Kategorie“ im Titel wie beim To-do
    const { title, category: hashtag } = extractHashtag(draft)
    if (!title) return
    const cat = (hashtag && (await createCategory(hashtag))) || category
    setItems([...items, { title, category: cat, level: points ? level : undefined, start: time.start, end: time.start && time.end && time.end > time.start ? time.end : undefined }])
    setDraft('')
    setTime({})
  }

  const save = async () => {
    if (!name.trim() || items.length === 0) return
    const data = { name: name.trim(), items }
    if (template.id) await db.todoTemplates.update(template.id, data)
    else await db.todoTemplates.add({ ...data, id: newId(), createdAt: Date.now() })
    toast(template.id ? 'Vorlage gespeichert' : `Vorlage „${data.name}“ angelegt`)
    onClose()
  }

  const remove = async () => {
    if (template.id && (await confirmDialog(`Vorlage „${template.name}“ löschen?`))) {
      await db.todoTemplates.delete(template.id)
      onClose()
    }
  }

  return (
    <>
      <Sheet open onClose={onClose} title={template.id ? 'Vorlage bearbeiten' : 'Neue Vorlage'}>
        <div className="space-y-5 pt-1 pb-2">
          <Field label="Name">
            <input autoFocus={!template.id} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Montag oder Putztag" className={inputClass} />
          </Field>

          <div className="space-y-2">
            <span className="flex items-center justify-between text-sm font-semibold">
              To-dos {items.length > 0 && <span className="font-normal text-muted">{items.length}</span>}
            </span>
            <TemplateItems items={items} colors={colors} onOpen={setOpen} onRemove={(i) => setItems(items.filter((_, j) => j !== i))} />

            {/* Neues To-do: Titel, darunter gleich Uhrzeit, Punkte und Kategorie – kein zweites Antippen nötig */}
            <form onSubmit={add} className="flex gap-2 pt-1">
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="To-do hinzufügen" className={inputClass} />
              <IconButton label="Hinzufügen" tone="brand" onClick={add} disabled={!draft.trim()}>
                <Plus size={19} />
              </IconButton>
            </form>
            <div className="space-y-3 rounded-3xl bg-bg px-4 py-3">
              <div className="space-y-1.5">
                <span className="block text-xs text-muted">Uhrzeit</span>
                <TimeFields value={time} suggest={nextFree} onChange={setTime} />
              </div>
              {points && (
                <div className="space-y-1.5">
                  <span className="block text-xs text-muted">Punkte</span>
                  <LevelPicker value={level} onChange={setLevel} />
                </div>
              )}
              <div className="space-y-1.5">
                <span className="block text-xs text-muted">Kategorie</span>
                <CategoryPicker value={category} onChange={(id) => setCategory(id)} />
              </div>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            {template.id && (
              <Button variant="ghost" onClick={remove} className="text-warn">
                Löschen
              </Button>
            )}
            <Button onClick={save} disabled={!name.trim() || items.length === 0} className="flex-1">
              {template.id ? 'Speichern' : 'Vorlage anlegen'}
            </Button>
          </div>
        </div>
      </Sheet>
      {open !== null && items[open] && (
        <ItemEditor
          item={items[open]}
          onClose={() => setOpen(null)}
          onSave={(item) => setItems(items.map((x, j) => (j === open ? item : x)))}
          onRemove={() => setItems(items.filter((_, j) => j !== open))}
        />
      )}
    </>
  )
}

/**
 * Einträge der Vorlage wie in der To-do-Liste: oben der Zeitplan (nach Uhrzeit, Höhe nach Dauer), darunter die übrigen
 * nach Kategorie gebündelt; im Farbmodus mit Pastellton an den Kategorie-Zeilen.
 */
function TemplateItems({ items, colors, onOpen, onRemove }: { items: TemplateTodo[]; colors?: boolean; onOpen: (i: number) => void; onRemove: (i: number) => void }) {
  const cats = useCategories()
  const indexed = items.map((it, i) => ({ it, i }))
  const timed = indexed.filter((x) => x.it.start).sort((a, b) => a.it.start!.localeCompare(b.it.start!))
  const rest = indexed.filter((x) => !x.it.start)
  const loose = rest.filter((x) => !findCategory(cats, x.it.category))
  const blocks = [
    ...(loose.length ? [{ cat: undefined, rows: loose }] : []),
    ...cats.map((cat) => ({ cat, rows: rest.filter((x) => x.it.category === cat.id) })).filter((b) => b.rows.length > 0),
  ]
  const present = [...new Set(items.flatMap((it) => (findCategory(cats, it.category) ? [it.category!] : [])))]
  const tints = colors ? categoryTints(present, cats) : undefined

  const row = ({ it, i }: { it: TemplateTodo; i: number }, isTimed?: boolean) => {
    const extra = isTimed ? timedExtra(it) : 0
    const time = timeLabel(it)
    return (
      <li key={i} className={`flex border-b border-line/70 pr-1 last:border-0 ${extra ? 'items-start' : 'items-center'}`} style={{ minHeight: timedHeight(extra) - 8 }}>
        {/* Antippen öffnet die Details: Uhrzeit, Kategorie, Punkte */}
        <button type="button" onClick={() => onOpen(i)} className={`flex min-h-12 min-w-0 flex-1 gap-2 self-stretch pl-4 text-left ${extra ? 'items-start pt-3' : 'items-center'}`}>
          <span className="min-w-0 flex-1 text-[15px] font-medium">{it.title}</span>
          {time && <span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-muted">{time}</span>}
          {it.level && <LevelDots level={it.level} />}
        </button>
        <div className={extra ? 'pt-1' : ''}>
          <IconButton label={`${it.title} entfernen`} tone="danger" onClick={() => onRemove(i)}>
            <X size={17} />
          </IconButton>
        </div>
      </li>
    )
  }

  if (items.length === 0) return null
  return (
    <div className="space-y-2">
      {timed.length > 0 && (
        <ul className="overflow-hidden rounded-3xl bg-bg">
          {timed.map((x, n) => {
            const cat = findCategory(cats, x.it.category)
            const prev = n > 0 ? findCategory(cats, timed[n - 1].it.category) : undefined
            const showCat = cat ? prev?.id !== cat.id : !!prev
            return (
              <Fragment key={x.i}>
                {showCat && <CategoryLine cat={cat} tint={cat && tints?.get(cat.id)} />}
                {row(x, true)}
              </Fragment>
            )
          })}
        </ul>
      )}
      {rest.length > 0 && (
        <ul className="overflow-hidden rounded-3xl bg-bg">
          {blocks.map((b) => (
            <Fragment key={b.cat?.id ?? 'ohne'}>
              {b.cat && <CategoryLine cat={b.cat} tint={tints?.get(b.cat.id)} />}
              {b.rows.map((x) => row(x))}
            </Fragment>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Uhrzeit wie im normalen To-do-Sheet: Felder „Von“ und „Bis“ (Bis erst mit Beginn), darunter „Ohne Uhrzeit“ */
function TimeFields({ value, suggest, onChange }: { value: Times; suggest?: string; onChange: (t: Times) => void }) {
  const [clock, setClock] = useState<'start' | 'end' | null>(null)
  const { start, end } = value
  const endInvalid = !!start && !!end && end <= start
  return (
    <>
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
        start && (
          <button type="button" onClick={() => onChange({})} className="h-8 px-1 text-xs text-muted">
            Ohne Uhrzeit
          </button>
        )
      )}
      {clock && (
        <TimePicker
          title={clock === 'start' ? 'Beginn' : 'Ende'}
          // Beginn: Vorschlag im Anschluss an das letzte To-do mit Uhrzeit; Ende startet eine Stunde nach dem Beginn
          value={clock === 'start' ? start || suggest || '' : end || (start ? plusHour(start) : '')}
          onChange={(v) => onChange(clock === 'start' ? { start: v, end } : { start, end: v })}
          onClose={() => setClock(null)}
        />
      )}
    </>
  )
}

/** „HH:MM“ plus eine Stunde, höchstens bis 23 Uhr */
const plusHour = (time: string) => `${String(Math.min(+time.slice(0, 2) + 1, 23)).padStart(2, '0')}${time.slice(2)}`

/** Details eines Vorlagen-Eintrags – wie beim To-do, nur ohne Tag (der kommt beim Laden) */
function ItemEditor({ item, onClose, onSave, onRemove }: { item: TemplateTodo; onClose: () => void; onSave: (item: TemplateTodo) => void; onRemove: () => void }) {
  const [title, setTitle] = useState(item.title)
  const [category, setCategory] = useState(item.category)
  const [level, setLevel] = useState<Level | undefined>(item.level)
  const [time, setTime] = useState<Times>({ start: item.start, end: item.end })
  const points = usePointsSettings().enabled
  const { start, end } = time

  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onSave({ title: title.trim(), category, level, start, end: start && end && end > start ? end : undefined })
    onClose()
  }

  return (
    <>
      <Sheet open onClose={onClose} title="To-do in der Vorlage">
        <form onSubmit={save} className="space-y-5 pt-1 pb-2">
          <Field label="Was ist zu tun?">
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </Field>

          <div className="space-y-2">
            <span className="flex items-center justify-between text-sm font-semibold">
              Uhrzeit <span className="font-normal text-muted">optional</span>
            </span>
            <TimeFields value={time} onChange={setTime} />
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

          <div className="flex gap-2 pt-1">
            <Button
              variant="ghost"
              onClick={() => {
                onRemove()
                onClose()
              }}
              className="text-warn"
            >
              Entfernen
            </Button>
            <Button type="submit" disabled={!title.trim()} className="flex-1">
              Übernehmen
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  )
}
