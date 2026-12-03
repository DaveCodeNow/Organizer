import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { StickyNote } from 'lucide-react'
import { db, type DayNote } from '../../lib/db'
import { Button, Sheet, fieldClass, inputClass } from '../../components/ui'

/**
 * Notizen an Zielen, To-dos und Tagen (Heute/Morgen). Einstieg ist überall dasselbe kleine Notiz-Symbol:
 * gedämpft, solange es keine Notiz gibt, in `caramel`, sobald eine da ist.
 */

/** Kleines Notiz-Symbol als Knopf (40px Tippfläche, optisch nur das Symbol). */
export function NoteButton({ has, label, onClick, className = '' }: { has: boolean; label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={has ? `Notiz zu ${label} ansehen` : `Notiz zu ${label} hinzufügen`}
      title={has ? 'Notiz' : 'Notiz hinzufügen'}
      className={`grid size-10 shrink-0 place-items-center rounded-full transition active:scale-90 ${has ? 'text-caramel' : 'text-muted/70'} ${className}`}
    >
      <StickyNote size={15} strokeWidth={has ? 2 : 1.75} />
    </button>
  )
}

/**
 * Bottom Sheet zum Lesen und Schreiben einer Notiz. Leer speichern = Notiz entfernen.
 * `withTitle`: zusätzlich eine Zeile für einen Titel (Tagesnotizen – so stehen sie im Notizbuch).
 */
export function NoteSheet({
  title,
  about,
  value,
  withTitle,
  titleValue,
  onSave,
  onClose,
}: {
  title: string
  about?: string
  value?: string
  withTitle?: boolean
  titleValue?: string
  onSave: (text: string | undefined, title?: string) => Promise<unknown> | void
  onClose: () => void
}) {
  const [text, setText] = useState(value ?? '')
  const [head, setHead] = useState(titleValue ?? '')
  const exists = !!value || !!titleValue
  const empty = !text.trim() && !head.trim()

  const save = async (e: FormEvent) => {
    e.preventDefault()
    await onSave(text.trim() || undefined, head.trim() || undefined)
    onClose()
  }

  const remove = async () => {
    await onSave(undefined, undefined)
    onClose()
  }

  return (
    <Sheet open onClose={onClose} title={title}>
      <form onSubmit={save} className="space-y-3 pt-1 pb-2">
        {about && <p className="-mt-1 truncate text-sm text-muted">{about}</p>}
        {withTitle && (
          <input
            value={head}
            onChange={(e) => setHead(e.target.value)}
            placeholder="Titel für den Tag (optional)"
            aria-label="Titel für den Tag"
            enterKeyHint="next"
            className={inputClass}
          />
        )}
        <textarea
          autoFocus={!exists}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder="Gedanken, Links, Details …"
          aria-label="Notiz"
          className={`${fieldClass} block w-full resize-none py-3`}
        />
        <div className="flex gap-2 pt-1">
          {exists && (
            <Button variant="ghost" onClick={remove} className="text-warn">
              Löschen
            </Button>
          )}
          <Button type="submit" disabled={!exists && empty} className="flex-1">
            Speichern
          </Button>
        </div>
      </form>
    </Sheet>
  )
}

/** Notiz eines Tages (Datensatz in `dayNotes`, ID = Datum). */
export const useDayNote = (day: string | undefined) => useLiveQuery(() => (day ? db.dayNotes.get(day) : undefined), [day])

export async function saveDayNote(day: string, text: string | undefined, title?: string) {
  if (text || title) await db.dayNotes.put({ id: day, title, text: text ?? '', updatedAt: Date.now() })
  else await db.dayNotes.delete(day)
}

/** Text der Tagesnotiz dezent unter der Überschrift „Heute“/„Morgen“; antippen öffnet die Notiz. */
export function DayNoteText({ note, onOpen }: { note: DayNote; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="mb-2 w-full rounded-2xl px-1 py-1 text-left text-sm text-muted">
      {note.title && <span className="block font-medium text-ink">{note.title}</span>}
      {note.text && <span className="line-clamp-3 whitespace-pre-line">{note.text}</span>}
    </button>
  )
}
