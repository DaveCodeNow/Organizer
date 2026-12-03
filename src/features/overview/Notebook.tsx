import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, Plus } from 'lucide-react'
import { db, type DayNote } from '../../lib/db'
import { fromISO, today } from '../../lib/dates'
import { IconButton, Sheet } from '../../components/ui'
import { NoteSheet, saveDayNote } from '../goals/Notes'

/**
 * Notizbuch: alle Tagesnotizen (aus Heute/Morgen in den To-dos) zum Nachlesen, neueste zuerst, nach Monat gruppiert.
 * Einstieg dezent über ein Symbol im Header der Übersicht.
 */

const longDate = (iso: string) => fromISO(iso).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const shortDate = (iso: string) => fromISO(iso).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
const monthName = (iso: string) => fromISO(iso).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })

export function NotebookButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton label="Notizbuch" onClick={() => setOpen(true)}>
        <BookOpen size={19} />
      </IconButton>
      {open && <Notebook onClose={() => setOpen(false)} />}
    </>
  )
}

function Notebook({ onClose }: { onClose: () => void }) {
  const notes = useLiveQuery(() => db.dayNotes.orderBy('id').reverse().toArray(), [])
  const [editing, setEditing] = useState<string | null>(null)
  const current = editing ? notes?.find((n) => n.id === editing) : undefined
  const day = today()
  const hasToday = notes?.some((n) => n.id === day)

  const months: { month: string; notes: DayNote[] }[] = []
  for (const n of notes ?? []) {
    const month = monthName(n.id)
    if (months.at(-1)?.month !== month) months.push({ month, notes: [] })
    months.at(-1)!.notes.push(n)
  }

  return (
    <Sheet open onClose={onClose} title="Notizbuch">
      <div className="space-y-5 pb-2">
        {notes && !hasToday && (
          <button
            type="button"
            onClick={() => setEditing(day)}
            className="flex min-h-11 w-full items-center gap-2 rounded-full border border-dashed border-line px-4 text-sm text-muted"
          >
            <Plus size={16} /> Notiz für heute schreiben
          </button>
        )}

        {notes && !notes.length && (
          <p className="px-1 text-sm text-muted">
            Noch keine Tagesnotizen. Du schreibst sie in den To-dos über das Notiz-Symbol neben „Heute“ oder „Morgen“ – mit Titel stehen sie hier.
          </p>
        )}

        {months.map(({ month, notes }) => (
          <section key={month}>
            <h3 className="mb-2 px-1 text-xs font-semibold tracking-wide text-muted uppercase">{month}</h3>
            <ul className="space-y-2">
              {notes.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => setEditing(n.id)} className="w-full rounded-2xl bg-bg px-4 py-3 text-left">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className={`min-w-0 truncate ${n.title ? 'font-serif text-[17px] leading-[1.2]' : 'text-sm text-muted'}`}>
                        {n.title ?? 'Ohne Titel'}
                      </span>
                      <span className="shrink-0 text-xs text-muted">{n.id === day ? 'Heute' : shortDate(n.id)}</span>
                    </span>
                    {n.text && <span className="mt-1 line-clamp-4 text-sm whitespace-pre-line text-ink/80">{n.text}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {editing && (
        <NoteSheet
          key={editing}
          title="Tagesnotiz"
          about={longDate(editing)}
          value={current?.text}
          withTitle
          titleValue={current?.title}
          onSave={(text, title) => saveDayNote(editing, text, title)}
          onClose={() => setEditing(null)}
        />
      )}
    </Sheet>
  )
}
