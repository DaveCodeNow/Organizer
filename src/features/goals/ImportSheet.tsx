import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, Repeat as RepeatIcon, StickyNote, Target } from 'lucide-react'
import { db, newId, uid, type Goal, type Todo } from '../../lib/db'
import { formatDate, fromISO, relativeDate } from '../../lib/dates'
import { Button, CheckCircle, Sheet, fieldClass } from '../../components/ui'
import { toast } from '../../components/Toast'
import { SymbolIcon } from '../../components/icons'
import { createCategory, useCategories } from './categories'
import { dayLabel, timeLabel } from './horizons'
import { levelInfo } from './points'
import { repeatLabel } from './repeat'
import { parseImport, type ImportGoal, type ImportItem, type ImportTodo } from './importText'

const EXAMPLE = `# Masterarbeit
Ziel: Masterarbeit abgeben · bis 31.03.2027
- Gliederung steht
- Kapitel 1 schreiben

Literatur sichten · morgen · 10:00–11:30 · wichtig
> Fokus auf Fanmobilität
Betreuer anschreiben · bis 15.12.

# Haushalt
Bad putzen · samstag · wöchentlich`

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Viele To-dos und Ziele mit Unterzielen auf einmal aus Text anlegen: erst einfügen, dann Vorschau mit Haken, dann übernehmen. */
export function ImportSheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [step, setStep] = useState<'text' | 'preview'>('text')
  const [off, setOff] = useState<Set<string>>(new Set())
  const [help, setHelp] = useState(false)
  const cats = useCategories()
  const todos = useLiveQuery(() => db.todos.filter((t) => !t.done && !t.archived).toArray(), [])
  const goals = useLiveQuery(() => db.goals.toArray(), [])

  const items = useMemo(() => parseImport(text), [text])

  /** To-do mit gleichem Titel und Termin ist schon offen */
  const isDup = (t: ImportTodo) => !!todos?.some((x) => same(x.title, t.title) && x.due === t.due)
  const existingGoal = (g: ImportGoal) => goals?.find((x) => !x.done && same(x.title, g.title))
  const newCats = [...new Set(items.flatMap((i) => (i.category && !cats.some((c) => same(c.name, i.category!)) ? [i.category] : [])))]

  const toPreview = () => {
    // Doppelte von vornherein abwählen
    setOff(new Set(items.filter((i) => i.kind === 'todo' && isDup(i)).map((i) => i.key)))
    setStep('preview')
  }
  const toggle = (key: string) => {
    const next = new Set(off)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    setOff(next)
  }

  const chosen = items.filter((i) => !off.has(i.key))
  const todoCount = chosen.filter((i) => i.kind === 'todo').length
  const goalCount = chosen.filter((i) => i.kind === 'goal').length

  const run = async () => {
    // Kategorien einmal anlegen bzw. finden (gleicher Name ohne Groß-/Kleinschreibung = dieselbe)
    const catIds = new Map<string, string | undefined>()
    for (const name of new Set(chosen.flatMap((i) => (i.category ? [i.category.toLowerCase()] : [])))) {
      const original = chosen.find((i) => i.category?.toLowerCase() === name)!.category!
      catIds.set(name, await createCategory(original))
    }
    const catOf = (i: ImportItem) => (i.category ? catIds.get(i.category.toLowerCase()) : undefined)
    const now = Date.now()

    const newTodos: Todo[] = chosen
      .filter((i): i is ImportTodo => i.kind === 'todo')
      .map((t, n) => ({
        id: newId(),
        title: t.title,
        due: t.due,
        fixed: t.due ? !!t.fixed : undefined,
        start: t.start,
        end: t.end,
        category: catOf(t),
        level: t.level,
        repeat: t.repeat,
        repeatDay: t.repeat && t.due ? fromISO(t.due).getDate() : undefined,
        note: t.note,
        done: false,
        // Reihenfolge aus dem Text beibehalten
        createdAt: now + n,
      }))

    await db.transaction('rw', db.todos, db.goals, async () => {
      await db.todos.bulkAdd(newTodos)
      for (const g of chosen.filter((i): i is ImportGoal => i.kind === 'goal')) {
        const subs = (titles: string[]) => titles.map((title) => ({ id: uid(), title, done: false }))
        const existing = existingGoal(g)
        if (existing) {
          // Vorhandenes Ziel: nur neue Unterziele dazu, Notiz anhängen, Zieldatum nur setzen, wenn noch keins da ist
          const fresh = g.subgoals.filter((s) => !existing.subgoals.some((x) => same(x.title, s)))
          await db.goals.update(existing.id, {
            subgoals: [...existing.subgoals, ...subs(fresh)],
            note: g.note ? [existing.note, g.note].filter(Boolean).join('\n\n') : existing.note,
            targetDate: existing.targetDate ?? g.targetDate,
            category: existing.category ?? catOf(g),
          })
        } else {
          await db.goals.add({ id: newId(), title: g.title, category: catOf(g), note: g.note, targetDate: g.targetDate, subgoals: subs(g.subgoals), done: false, createdAt: now } as Goal)
        }
      }
    })
    const parts = [todoCount && `${todoCount} ${todoCount === 1 ? 'To-do' : 'To-dos'}`, goalCount && `${goalCount} ${goalCount === 1 ? 'Ziel' : 'Ziele'}`].filter(Boolean)
    toast(`${parts.join(' und ')} übernommen`)
    onClose()
  }

  return (
    <Sheet open onClose={onClose} title={step === 'text' ? 'Importieren' : 'Vorschau'}>
      {step === 'text' ? (
        <div className="space-y-4 pt-1 pb-2">
          <p className="text-sm text-muted">Eine Zeile pro To-do. Angaben nach „·“ oder „|“, die Reihenfolge ist egal.</p>
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            placeholder={EXAMPLE}
            aria-label="Text zum Importieren"
            className={`${fieldClass} block w-full resize-y py-3 font-mono text-[13px] leading-relaxed`}
          />
          <div>
            <button type="button" onClick={() => setHelp(!help)} className="-my-2 flex h-10 items-center gap-1 px-1 text-sm text-muted">
              So geht’s <ChevronDown size={15} className={`transition ${help ? 'rotate-180' : ''}`} />
            </button>
            {help && <Help onExample={() => setText(EXAMPLE)} />}
          </div>
          <Button onClick={toPreview} disabled={items.length === 0} className="w-full">
            {items.length ? `Vorschau · ${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}` : 'Vorschau'}
          </Button>
        </div>
      ) : (
        <div className="space-y-4 pt-1 pb-2">
          {newCats.length > 0 && <p className="text-sm text-muted">Neue Kategorien: {newCats.join(', ')}</p>}
          <ul className="overflow-hidden rounded-3xl bg-bg">
            {items.map((i) => (
              <PreviewRow
                key={i.key}
                item={i}
                on={!off.has(i.key)}
                onToggle={() => toggle(i.key)}
                hint={i.kind === 'todo' ? (isDup(i) ? 'Gibt es schon' : undefined) : existingGoal(i) ? 'Ziel gibt es schon – neue Unterziele kommen dazu' : undefined}
                emoji={cats.find((c) => i.category && same(c.name, i.category))?.emoji}
              />
            ))}
          </ul>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep('text')}>
              Zurück
            </Button>
            <Button onClick={run} disabled={chosen.length === 0} className="flex-1">
              {chosen.length ? `${chosen.length} übernehmen` : 'Nichts ausgewählt'}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

function PreviewRow({ item, on, onToggle, hint, emoji }: { item: ImportItem; on: boolean; onToggle: () => void; hint?: string; emoji?: string }) {
  const meta = item.kind === 'todo' ? todoMeta(item) : [item.category, item.targetDate && `bis ${formatDate(item.targetDate)}`]
  return (
    <li className="border-b border-line/70 py-2 pr-4 pl-1 last:border-0">
      <div className="flex min-h-10 items-start gap-2">
        <button type="button" onClick={onToggle} aria-label={on ? `${item.title} weglassen` : `${item.title} mitnehmen`} className="-my-1 grid size-10 shrink-0 place-items-center">
          <CheckCircle checked={on} small />
        </button>
        <div className="min-w-0 flex-1 pt-2">
          <p className={`text-[15px] ${on ? 'font-medium' : 'text-muted'}`}>
            {item.kind === 'goal' && <Target size={15} className="mr-1.5 -mt-0.5 inline-block text-brand" aria-label="Ziel" />}
            {item.kind === 'todo' && emoji && <SymbolIcon value={emoji} size={15} className="mr-1.5 -mt-0.5 inline-block text-brand" />}
            {item.title}
            {item.kind === 'todo' && item.repeat && <RepeatIcon size={13} className="ml-1.5 -mt-0.5 inline-block text-muted" aria-label="Wiederkehrend" />}
            {item.note && <StickyNote size={13} className="ml-1.5 -mt-0.5 inline-block text-caramel" aria-label="Mit Notiz" />}
          </p>
          <p className="text-xs text-muted">{meta.filter(Boolean).join(' · ')}</p>
          {item.kind === 'goal' && item.subgoals.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-sm text-muted">
              {item.subgoals.map((s, n) => (
                <li key={n} className="flex gap-2">
                  <span aria-hidden>–</span>
                  {s}
                </li>
              ))}
            </ul>
          )}
          {item.unknown.length > 0 && <p className="text-xs text-warn">Nicht erkannt, steht im Titel: {item.unknown.map((u) => `„${u}“`).join(', ')}</p>}
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
      </div>
    </li>
  )
}

function todoMeta(t: ImportTodo) {
  const when = !t.due ? 'Ohne Termin' : t.fixed || t.repeat ? dayLabel(t.due) : `bis ${relativeDate(t.due)}`
  return [t.category, when, timeLabel(t), t.level && levelInfo(t.level).label, t.repeat && t.due && repeatLabel(t.repeat, t.due)]
}

const RULES: Array<[string, string]> = [
  ['# Name', 'Kategorie für alle Zeilen darunter (wird angelegt, falls neu); „# Ohne“ hebt sie auf'],
  ['Ziel: Titel', 'legt ein Ziel an – oder ergänzt ein vorhandenes mit gleichem Namen'],
  ['- Unterziel', 'direkt unter „Ziel:“, bis zur nächsten Leerzeile'],
  ['> Text', 'Notiz zur Zeile darüber'],
  ['heute, morgen, Freitag, am 4.12.', 'fester Tag (steht im Kalender)'],
  ['diese Woche, nächste Woche, diesen Monat, dieses Jahr, bis 15.12.', 'Zeitraum'],
  ['10:00, 9 Uhr, 9–11, 14:30-16:00', 'Uhrzeit (ohne Tag: heute)'],
  ['leicht, mittel, wichtig', 'Punkte-Stufe'],
  ['wöchentlich, monatlich, vierteljährlich, halbjährlich, jährlich', 'Wiederholung'],
  ['#Kategorie im Titel', 'Kategorie nur für diese Zeile'],
]

function Help({ onExample }: { onExample: () => void }) {
  return (
    <div className="mt-2 space-y-2 rounded-3xl bg-bg px-4 py-3">
      <dl className="space-y-1.5 text-sm">
        {RULES.map(([k, v]) => (
          <div key={k}>
            <dt className="font-medium">{k}</dt>
            <dd className="text-muted">{v}</dd>
          </div>
        ))}
      </dl>
      <button type="button" onClick={onExample} className="-mx-1 h-10 px-1 text-sm font-semibold text-brand">
        Beispiel einfügen
      </button>
    </div>
  )
}
