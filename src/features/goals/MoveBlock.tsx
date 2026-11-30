import { useMemo, useState } from 'react'
import { SymbolIcon } from '../../components/icons'
import { db, type Todo } from '../../lib/db'
import { addDays, formatDate, today } from '../../lib/dates'
import { Button, Sheet } from '../../components/ui'
import { toast } from '../../components/Toast'
import type { CategoryInfo } from './categories'
import { DayPicker, PlanList, onDay, useConflicts, useDayTodos, type PlanEntry, type Times } from './DayPlan'

/*
 * Einen ganzen Kategorie-Block einer Zeitgruppe (z. B. „Putzen“ in Heute) auf einen anderen Tag legen.
 * Ohne Uhrzeiten geht das direkt; Uhrzeiten werden mit den To-dos des Zieltags verglichen –
 * überschneidet sich etwas, muss dafür eine neue Zeit gewählt (oder die Uhrzeit weggelassen) werden.
 */
export function MoveBlock({ cat, items, onClose }: { cat: CategoryInfo; items: Todo[]; onClose: () => void }) {
  // Vorschlag: alle am selben Tag → einen Tag später, Überfällige → heute
  const [target, setTarget] = useState<string | undefined>(() => {
    const days = new Set(items.map((t) => t.due))
    const only = days.size === 1 ? items[0].due : undefined
    if (!only) return undefined
    return only < today() ? today() : addDays(only, 1)
  })
  const [times, setTimes] = useState<Record<string, Times>>(() => Object.fromEntries(items.map((t) => [t.id, { start: t.start, end: t.end }])))

  const ids = useMemo(() => new Set(items.map((t) => t.id)), [items])
  const entries = useMemo<PlanEntry[]>(() => items.map((t) => ({ key: t.id, title: t.title, repeat: !!t.repeat })), [items])
  const dayTodos = useDayTodos(target, ids)
  const conflicts = useConflicts(entries, times, dayTodos)

  const sameDay = !!target && items.every((t) => t.due === target)
  const hasRepeat = items.some((t) => t.repeat)

  const move = async () => {
    if (!target || conflicts.size) return
    await db.todos.bulkUpdate(
      items.map((t) => {
        const { start, end } = times[t.id]
        // Wiederkehrende: ursprünglichen Termin merken, damit die nächsten am gewohnten Tag kommen
        const origin = t.repeat ? (t.movedFrom ?? t.due) : undefined
        return { key: t.id, changes: { due: target, fixed: true, start, end: start ? end : undefined, movedFrom: origin === target ? undefined : origin } }
      }),
    )
    toast(`${cat.name} ${onDay(target)} verschoben`)
    onClose()
  }

  return (
    <Sheet open onClose={onClose} title={`${cat.name} verschieben`}>
      <div className="space-y-5 pt-1 pb-2">
        <DayPicker label="Auf welchen Tag?" value={target} onChange={setTarget} />

        <div className="space-y-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <SymbolIcon value={cat.emoji} size={15} className="shrink-0 text-brand" />
            {items.length} {items.length === 1 ? 'To-do' : 'To-dos'}
          </span>
          <PlanList entries={entries} times={times} onTimes={setTimes} conflicts={conflicts} />
          {conflicts.size > 0 ? (
            <p className="px-1 text-xs text-muted">Tippe auf die markierte Uhrzeit, um eine neue zu wählen.</p>
          ) : (
            hasRepeat && <p className="px-1 text-xs text-muted">Wiederkehrende werden nur dieses Mal verschoben, die nächsten kommen am gewohnten Tag.</p>
          )}
        </div>

        <Button onClick={move} disabled={!target || sameDay || conflicts.size > 0 || !dayTodos} className="w-full">
          {target && !sameDay ? `${onDay(target).replace(/^a/, 'A')} verschieben` : 'Verschieben'}
        </Button>
        {target && target < today() && <p className="-mt-3 text-center text-xs text-muted">Der Tag liegt in der Vergangenheit ({formatDate(target)}).</p>}
      </div>
    </Sheet>
  )
}
