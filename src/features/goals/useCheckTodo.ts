import { useRef, useState } from 'react'
import { db, type GoalCategory, type Todo } from '../../lib/db'
import { startOfWeek, toISO, today } from '../../lib/dates'
import { toast } from '../../components/Toast'
import { celebrate } from '../../components/Celebration'
import { celebrateCheck, toneOf, type Strength, type Tone } from '../../lib/celebrate'
import { categoryTints } from './categories'
import { groupOf } from './horizons'
import { LEVEL_POINTS, pointsLabel, pointsOf, usePointsSettings, weekStats } from './points'
import { isPlanned, toggleTodo } from './repeat'

/*
 * Abhaken mit kleiner Feier – überall, wo To-dos abgehakt werden (Liste, Kalender).
 * Stärke nach Punkten (ohne Punktesystem/Stufe: 0). Die Zeile bleibt kurz abgehakt stehen,
 * erst dann wird gespeichert – sonst verschwindet sie sofort aus der Gruppe und man sieht nichts.
 */
const HOLD_MS = [450, 450, 650, 950] as const

export function useCheckTodo(cats: ReadonlyArray<GoalCategory>) {
  const points = usePointsSettings()
  // id → kräftige Farbe, solange die Zeile abgehakt stehen bleibt
  const [pending, setPending] = useState<ReadonlyMap<string, string>>(new Map())
  const busy = useRef(new Set<string>())

  /** `target`: der angetippte Knopf (enthält den Haken); `tint`: Farbe der Kategorie in dieser Gruppe, falls bekannt. */
  const check = (todo: Todo, target: Element, tint?: string) => {
    if (todo.done) return void toggleTodo(todo)
    if (busy.current.has(todo.id)) return
    busy.current.add(todo.id)

    const strength = (points.enabled && todo.level ? LEVEL_POINTS[todo.level] : 0) as Strength
    const cat = todo.category ? cats.find((c) => c.id === todo.category) : undefined
    const tone = toneOf(tint ?? (cat && categoryTints([cat.id], cats).get(cat.id)))
    celebrateCheck(target.querySelector('[data-check]') ?? target, tone, strength, target.closest('li'))
    setPending((p) => new Map(p).set(todo.id, tone.deep))

    setTimeout(async () => {
      await toggleTodo(todo)
      busy.current.delete(todo.id)
      // Erst etwas später lösen: bis die Liste neu geladen ist, soll der Haken nicht kurz leer aufblitzen
      setTimeout(
        () =>
          setPending((p) => {
            const next = new Map(p)
            next.delete(todo.id)
            return next
          }),
        400,
      )
      await announce(todo, strength, tone, cat?.emoji, points.enabled, points.weeklyGoal)
    }, HOLD_MS[strength])
  }

  return { check, pendingColor: (id: string) => pending.get(id) }
}

/** Text nach dem Abhaken; bei „Wichtig“, „Heute ist alles erledigt“ und erreichtem Wochenziel eine Karte. */
async function announce(todo: Todo, strength: Strength, tone: Tone, symbol: string | undefined, pointsOn: boolean, goal: number | undefined) {
  const all = await db.todos.toArray()
  const t = today()
  const gained = strength ? ` · ${pointsLabel(strength)} gesammelt` : ''

  // „Heute“ ist leer – nur, wenn gerade ein To-do von heute abgehakt wurde
  const dayDone = groupOf(todo.due) === 'heute' && !all.some((x) => !x.done && !x.archived && !x.aside && !isPlanned(x) && groupOf(x.due) === 'heute')

  let week: { total: number; goal: number } | undefined
  if (pointsOn && goal && strength) {
    const total = weekStats(all, await db.goalCategories.toArray(), startOfWeek()).total
    if (total >= goal && total - strength < goal) week = { total, goal }
  }

  if (strength === 3) celebrate({ kind: 'todo', title: todo.title, sub: `Erledigt${gained}`, symbol, tone })
  else if (!dayDone && !week) toast(`Erledigt${gained}`)

  if (week)
    celebrate({ kind: 'week', title: 'Wochenziel erreicht', sub: `${week.total} von ${week.goal} Punkten diese Woche`, goal: week.goal, from: (week.total - strength) / week.goal })

  if (dayDone) {
    const doneToday = all.filter((x) => x.done && x.doneAt && toISO(new Date(x.doneAt)) === t)
    const pts = doneToday.reduce((sum, x) => sum + pointsOf(x), 0)
    const parts = [doneToday.length === 1 ? '1 To-do' : `${doneToday.length} To-dos`, pointsOn && pts ? pointsLabel(pts) : '']
    celebrate({ kind: 'day', title: 'Heute ist alles erledigt', sub: parts.filter(Boolean).join(' · ') })
  }
}
