import { useLiveQuery } from 'dexie-react-hooks'
import { db, type FixedCost, type Goal, type Todo } from '../../lib/db'
import { addDays, fromISO, startOfWeek, toISO, today } from '../../lib/dates'
import { byTime, isFixed } from '../goals/horizons'
import { stepDue } from '../goals/repeat'
import { cancelDeadline } from './costs'

/*
 * Kalender der Übersicht: sammelt alles mit einem echten Tag aus den Modulen.
 * To-dos nur mit festem Tag (`isFixed`) – Zeiträume wie „Diese Woche“ würden sich sonst auf Sonntagen stapeln.
 * Wiederkehrende To-dos: gespeichert ist nur das nächste Vorkommen; die folgenden werden hier vorausberechnet
 * (`projected`) – sie entstehen erst wirklich, wenn das vorige abgehakt wird.
 */

export type CalEvent =
  | { kind: 'todo'; todo: Todo; projected?: boolean }
  | { kind: 'kuendigen'; cost: FixedCost }
  | { kind: 'ende'; cost: FixedCost }
  | { kind: 'ziel'; goal: Goal }

/** So weit voraus werden Wiederholungen berechnet */
const PROJECT_DAYS = 400

/** Reihenfolge unter „Allgemein“ und bei den Punkten */
const ORDER: Record<CalEvent['kind'], number> = { kuendigen: 0, ende: 1, ziel: 2, todo: 3 }

/** Alle Termine, nach Tag (YYYY-MM-DD) gruppiert. */
export function useCalendar() {
  return useLiveQuery(async () => {
    const [todos, goals, costs] = await Promise.all([db.todos.toArray(), db.goals.toArray(), db.fixedCosts.toArray()])
    const map = new Map<string, CalEvent[]>()
    const add = (day: string, e: CalEvent) => map.set(day, [...(map.get(day) ?? []), e])
    const limit = addDays(today(), PROJECT_DAYS)

    for (const t of todos) {
      if (t.archived || !t.due || !isFixed(t)) continue
      add(t.due, { kind: 'todo', todo: t })
      if (t.repeat && !t.done) {
        const day = t.repeatDay ?? fromISO(t.due).getDate()
        for (let d = stepDue(t.due, t.repeat, day); d <= limit; d = stepDue(d, t.repeat, day)) add(d, { kind: 'todo', todo: t, projected: true })
      }
    }
    for (const g of goals) if (!g.done && g.targetDate) add(g.targetDate, { kind: 'ziel', goal: g })
    for (const c of costs) {
      const deadline = cancelDeadline(c)
      if (deadline) add(deadline, { kind: 'kuendigen', cost: c })
      if (c.contractEnd) add(c.contractEnd, { kind: 'ende', cost: c })
    }
    for (const list of map.values()) list.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (a.kind === 'todo' && b.kind === 'todo' ? Number(a.todo.done) - Number(b.todo.done) || byTime(a.todo, b.todo) : 0))
    return map
  }, [])
}

/** Punktfarbe je Art: Fristen in Terrakotta, Ziele in Salbei, To-dos in Karamell. Erledigte To-dos ohne Punkt. */
export function dotsOf(events: CalEvent[] | undefined) {
  const kinds = new Set<string>()
  for (const e of events ?? []) {
    if (e.kind === 'todo') !e.todo.done && kinds.add('bg-caramel')
    else if (e.kind === 'ziel') kinds.add('bg-brand')
    else kinds.add('bg-warn')
  }
  return [...kinds]
}

export const eventTitle = (e: CalEvent) =>
  e.kind === 'todo' ? e.todo.title : e.kind === 'ziel' ? e.goal.title : e.kind === 'kuendigen' ? `${e.cost.name} kündigen` : `${e.cost.name}: Vertragsende`

export const eventKey = (e: CalEvent) => `${e.kind}-${e.kind === 'todo' ? e.todo.id : e.kind === 'ziel' ? e.goal.id : e.cost.id}`

/** Die Tage eines Monatsrasters (Mo–So, inkl. Randtage der Nachbarmonate). `month` = beliebiger Tag im Monat. */
export function monthGrid(month: string) {
  const d = fromISO(month)
  const first = toISO(new Date(d.getFullYear(), d.getMonth(), 1))
  const last = toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0))
  const days: string[] = []
  for (let x = startOfWeek(first); x <= last || days.length % 7; x = addDays(x, 1)) days.push(x)
  return days
}

export const WEEKDAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

// ---------- Zeitraster ----------

export const toMin = (hm: string) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5)
export const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** Ohne Ende gilt ein To-do im Raster als einstündig. */
export const DEFAULT_MIN = 60

export interface Placed {
  e: Extract<CalEvent, { kind: 'todo' }>
  top: number
  /** Minuten */
  length: number
  /** Spalte innerhalb überlappender Blöcke und deren Anzahl */
  col: number
  cols: number
}

/** Blöcke mit Uhrzeit eines Tages anordnen: überlappende stehen nebeneinander. */
export function layoutDay(events: CalEvent[] | undefined): Placed[] {
  const timed = (events ?? []).filter((e): e is Extract<CalEvent, { kind: 'todo' }> => e.kind === 'todo' && !!e.todo.start)
  const items = timed
    .map((e) => {
      const top = toMin(e.todo.start!)
      const end = e.todo.end ? toMin(e.todo.end) : top + DEFAULT_MIN
      return { e, top, length: Math.max(end - top, 15), col: 0, cols: 1 }
    })
    .sort((a, b) => a.top - b.top || b.length - a.length)

  // Gruppen, die sich (auch über Ketten) überschneiden, teilen sich die Breite
  let group: typeof items = []
  let groupEnd = -1
  const flush = () => {
    const ends: number[] = []
    for (const it of group) {
      let c = ends.findIndex((end) => end <= it.top)
      if (c === -1) c = ends.length
      ends[c] = it.top + it.length
      it.col = c
    }
    for (const it of group) it.cols = ends.length
    group = []
  }
  for (const it of items) {
    if (it.top >= groupEnd) {
      flush()
      groupEnd = -1
    }
    group.push(it)
    groupEnd = Math.max(groupEnd, it.top + it.length)
  }
  flush()
  return items
}
