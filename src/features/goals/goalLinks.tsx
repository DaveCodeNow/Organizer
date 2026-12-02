import { useSyncExternalStore, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Funnel, Target, X } from 'lucide-react'
import { db, type Goal, type Todo } from '../../lib/db'
import { Button, Sheet } from '../../components/ui'
import { SymbolIcon } from '../../components/icons'
import { useCategories } from './categories'

/*
 * To-dos mit Zielen verknüpfen (`todo.goal`) und die To-do-Liste nach Zielen und Kategorien filtern.
 * Ziele stehen über den Kategorien: ein To-do hat höchstens ein Ziel und höchstens eine Kategorie.
 */

/**
 * Verknüpfte To-dos ohne Kategorie bekommen die Kategorie ihres Ziels. Läuft beim Öffnen von „Ziele & To-dos“
 * (holt z. B. ältere Importe nach) – über normale Transaktionen, damit der Sync die Änderung mitbekommt.
 */
export async function applyGoalCategories() {
  const cats = new Map((await db.goals.toArray()).flatMap((g) => (g.category ? [[g.id, g.category] as const] : [])))
  if (!cats.size) return
  await db.todos.filter((t) => !t.category && !!t.goal && cats.has(t.goal)).modify((t) => {
    t.category = cats.get(t.goal!)
  })
}

/**
 * Kategorie eines Ziels geändert: verknüpfte To-dos ziehen mit – außer denen, die bewusst eine andere Kategorie haben
 * (weder keine noch die bisherige des Ziels).
 */
export async function moveGoalCategory(goal: string, from: string | undefined, to: string | undefined) {
  if (from === to) return
  await db.todos.filter((t) => t.goal === goal && (!t.category || t.category === from)).modify((t) => {
    if (to) t.category = to
    else delete t.category
  })
}

/** Offene Ziele, nach Anlage sortiert */
export const useActiveGoals = () => useLiveQuery(() => db.goals.filter((g) => !g.done).sortBy('createdAt'), [])

/** Gewählte Ziele und Kategorien (IDs). Ein To-do passt, wenn sein Ziel ODER seine Kategorie gewählt ist. */
export interface TodoFilter {
  goals: string[]
  cats: string[]
}
export const NO_FILTER: TodoFilter = { goals: [], cats: [] }
export const isFiltering = (f: TodoFilter) => f.goals.length + f.cats.length > 0
export const matchesFilter = (t: Todo, f: TodoFilter) =>
  !isFiltering(f) || (!!t.goal && f.goals.includes(t.goal)) || (!!t.category && f.cats.includes(t.category))

/**
 * Ein Filter für To-dos und Einkaufsliste: wer in den To-dos nach einem Ziel filtert und zum Einkauf wechselt,
 * sieht dort dieselbe Auswahl. Nur im Speicher – beim Neustart ist der Filter aus.
 */
let shared: TodoFilter = NO_FILTER
const listeners = new Set<() => void>()
export function setSharedFilter(f: TodoFilter) {
  shared = f
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useSharedFilter = () => useSyncExternalStore(subscribe, () => shared)

/** Kleiner Auswahl-Chip (mehrfach wählbar) */
function ToggleChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-9 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition active:scale-95 ${
        on ? 'border-brand bg-brand-soft text-brand-ink' : 'border-line bg-surface text-muted'
      }`}
    >
      {children}
    </button>
  )
}

/** Symbol der Kategorie des Ziels – die Zielscheibe steht einmal in der Überschrift, nicht an jedem Ziel */
function GoalSymbol({ goal }: { goal: Goal }) {
  const emoji = useCategories().find((c) => c.id === goal.category)?.emoji
  return emoji ? <SymbolIcon value={emoji} size={14} className="shrink-0 text-brand" /> : null
}

/** Überschrift für die Ziel-Auswahl, mit der Zielscheibe für alle */
export function GoalsHeading({ children, trailing }: { children: ReactNode; trailing?: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-sm font-semibold">
      <Target size={15} className="shrink-0 text-brand" />
      {children}
      {trailing && <span className="ml-auto font-normal text-muted">{trailing}</span>}
    </span>
  )
}

/** Ziel-Auswahl im To-do-Sheet: „Kein Ziel“ + offene Ziele (ein erreichtes bleibt sichtbar, wenn es gerade gewählt ist). */
export function GoalPicker({ value, onChange }: { value: string | undefined; onChange: (goal: Goal | undefined) => void }) {
  const goals = useLiveQuery(() => db.goals.filter((g) => !g.done || g.id === value).sortBy('createdAt'), [value])
  if (!goals?.length) return <p className="text-xs text-muted">Noch keine Ziele – lege sie unter „Ziele“ an.</p>
  return (
    <div className="flex flex-wrap gap-2">
      <ToggleChip on={!value} onClick={() => onChange(undefined)}>
        Kein Ziel
      </ToggleChip>
      {goals.map((g) => (
        <ToggleChip key={g.id} on={g.id === value} onClick={() => onChange(g)}>
          <GoalSymbol goal={g} />
          <span className="truncate">{g.title}</span>
        </ToggleChip>
      ))}
    </div>
  )
}

/** Filter-Sheet hinter dem Trichter-Knopf */
export function FilterSheet({ value, onChange, onClose }: { value: TodoFilter; onChange: (f: TodoFilter) => void; onClose: () => void }) {
  const goals = useActiveGoals()
  const cats = useCategories()
  const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  return (
    <Sheet open onClose={onClose} title="Filtern">
      <div className="space-y-5 pt-1 pb-2">
        <p className="text-sm text-muted">Nur zeigen, was zu einem der gewählten Ziele oder Kategorien gehört. Gilt für To-dos und Einkaufsliste.</p>
        <div className="space-y-2">
          <GoalsHeading>Ziele</GoalsHeading>
          {goals?.length ? (
            <div className="flex flex-wrap gap-2">
              {goals.map((g) => (
                <ToggleChip key={g.id} on={value.goals.includes(g.id)} onClick={() => onChange({ ...value, goals: flip(value.goals, g.id) })}>
                  <GoalSymbol goal={g} />
                  <span className="truncate">{g.title}</span>
                </ToggleChip>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted">Keine offenen Ziele</p>
          )}
        </div>
        <div className="space-y-2">
          <span className="block text-sm font-semibold">Kategorien</span>
          {cats.length ? (
            <div className="flex flex-wrap gap-2">
              {cats.map((c) => (
                <ToggleChip key={c.id} on={value.cats.includes(c.id)} onClick={() => onChange({ ...value, cats: flip(value.cats, c.id) })}>
                  <SymbolIcon value={c.emoji} size={14} className="shrink-0 text-brand" />
                  <span className="truncate">{c.name}</span>
                </ToggleChip>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted">Keine Kategorien</p>
          )}
        </div>
        <div className="flex gap-2 pt-1">
          {isFiltering(value) && (
            <Button variant="ghost" onClick={() => onChange(NO_FILTER)}>
              Filter aus
            </Button>
          )}
          <Button onClick={onClose} className="flex-1">
            Fertig
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

/** Leiste über der gefilterten Liste: was gefiltert ist, mit einem Knopf zum Aufheben. */
export function FilterBar({ filter, count, unit = ['To-do', 'To-dos'], onEdit, onClear }: { filter: TodoFilter; count: number; unit?: [string, string]; onEdit: () => void; onClear: () => void }) {
  const goals = useActiveGoals()
  const cats = useCategories()
  const names = [
    ...filter.goals.map((id) => goals?.find((g) => g.id === id)?.title ?? 'Ziel'),
    ...filter.cats.map((id) => cats.find((c) => c.id === id)?.name ?? 'Kategorie'),
  ]
  return (
    <div className="mx-5 mt-1 flex items-center gap-1 rounded-full bg-sand pl-4">
      <button type="button" onClick={onEdit} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left text-sm text-ink">
        <Funnel size={15} className="shrink-0 text-brand" />
        <span className="truncate">
          <span className="font-semibold">{names.join(', ')}</span> · {count} {count === 1 ? unit[0] : unit[1]}
        </span>
      </button>
      <button type="button" onClick={onClear} aria-label="Filter aufheben" title="Filter aufheben" className="grid size-10 shrink-0 place-items-center rounded-full text-ink transition active:scale-90">
        <X size={17} />
      </button>
    </div>
  )
}
