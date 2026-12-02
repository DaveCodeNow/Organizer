import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addToList, db, newId, productId, rememberProducts, type Ingredient, type Recipe, type Template } from '../../lib/db'
import { categoryOf, guessCategory } from '../../lib/categories'
import { parseBulk } from '../../lib/parse'
import { Button, CheckCircle, Chips, Sheet, fieldClass, inputClass } from '../../components/ui'
import { toast } from '../../components/Toast'

/** Standardmäßig abgewählt: kommt aus dem Hahn */
const SKIP = /^(leitungs|warmes |kaltes |lauwarmes )?wasser$/i

/**
 * Viele Produkte auf einmal: Text einfügen (z. B. Zutaten oder Materialien aus einem Rezept von Claude),
 * jede Zeile wird ein Produkt mit Menge und Kategorie. Vorschau mit Haken, dann auf die Liste.
 */
export function PasteSheet({ open, goal, onClose }: { open: boolean; /** Ziel aus dem aktiven Filter (genau eins gewählt) */ goal?: string; onClose: () => void }) {
  const [text, setText] = useState('')
  // Von Hand umgeschaltete Einträge (gegenüber der Voreinstellung), nach Name
  const [toggled, setToggled] = useState<Set<string>>(new Set())
  // Optional zusätzlich als gespeicherte Liste oder Rezept ablegen
  const [saveAs, setSaveAs] = useState<'' | 'liste' | 'rezept'>('')
  const [name, setName] = useState('')
  const products = useLiveQuery(() => db.products.toArray(), [])
  const onList = useLiveQuery(() => db.listItems.filter((i) => !i.checked).toArray(), [])

  const entries = useMemo(() => parseBulk(text), [text])
  const key = (name: string) => name.toLowerCase()
  const isOn = (name: string) => !SKIP.test(name) !== toggled.has(key(name))
  const chosen = entries.filter((e) => isOn(e.name))

  const toggle = (name: string) => {
    const next = new Set(toggled)
    if (next.has(key(name))) next.delete(key(name))
    else next.add(key(name))
    setToggled(next)
  }

  const close = () => {
    setText('')
    setToggled(new Set())
    setSaveAs('')
    setName('')
    onClose()
  }

  const categoryFor = (n: string) => products?.find((p) => p.id === productId(n))?.category ?? guessCategory(n)
  const missingName = !!saveAs && !name.trim()

  /** Als gespeicherte Liste bzw. Rezept ablegen; gibt den Teil für die Meldung zurück */
  const save = async () => {
    if (!saveAs || !name.trim()) return undefined
    const items: Ingredient[] = chosen.map((e) => ({ name: e.name, quantity: e.quantity, category: categoryFor(e.name) }))
    if (saveAs === 'liste') await db.templates.add({ id: newId(), name: name.trim(), items, createdAt: Date.now() } as Template)
    else {
      await db.recipes.add({ id: newId(), name: name.trim(), emoji: 'salad', ingredients: items, createdAt: Date.now() } as Recipe)
      // Wie beim Rezept-Editor: Produkte für Vorschläge merken, ohne als Einkauf zu zählen
      await rememberProducts(items, false)
    }
    return `${saveAs === 'liste' ? 'Liste' : 'Rezept'} „${name.trim()}“ gespeichert`
  }

  const run = async (add: boolean) => {
    const saved = await save()
    if (add) await addToList(chosen.map((e) => ({ ...e, goal })))
    const added = add ? `${chosen.length} ${chosen.length === 1 ? 'Produkt' : 'Produkte'} hinzugefügt` : undefined
    toast([added, saved].filter(Boolean).join(' · '))
    close()
  }

  return (
    <Sheet open={open} onClose={close} title="Liste einfügen">
      <div className="space-y-4 pt-1 pb-2">
        <p className="text-sm text-muted">Eine Zeile pro Produkt, gern direkt aus einem Rezept. Mengen und Kategorien werden erkannt, Überschriften und Hinweise wie „fein gehackt“ fallen weg.</p>
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          placeholder={'250 g Mehl\n2 Eier\n1 Zwiebel, fein gehackt\nSalz und Pfeffer\n4 Holzschrauben'}
          aria-label="Produkte einfügen"
          className={`${fieldClass} block w-full resize-y py-3 text-[15px]`}
        />

        {entries.length > 0 && (
          <ul className="overflow-hidden rounded-3xl bg-bg">
            {entries.map((e) => {
              const on = isOn(e.name)
              const cat = categoryOf(categoryFor(e.name))
              const already = onList?.some((i) => key(i.name) === key(e.name))
              return (
                <li key={e.name} className="border-b border-line/70 last:border-0">
                  <button type="button" onClick={() => toggle(e.name)} aria-pressed={on} className="flex min-h-12 w-full items-center gap-3 py-1.5 pr-4 pl-3 text-left">
                    <CheckCircle checked={on} small />
                    <cat.icon size={16} className={`shrink-0 ${on ? 'text-brand' : 'text-muted'}`} aria-label={cat.label} />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[15px] ${on ? 'font-medium' : 'text-muted'}`}>{e.name}</span>
                      {already && <span className="block text-xs text-muted">Steht schon auf der Liste{e.quantity ? ' – Menge wird ergänzt' : ''}</span>}
                    </span>
                    {e.quantity && <span className="shrink-0 rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-ink/80">{e.quantity}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {entries.length > 0 && (
          <div className="space-y-2">
            <span className="block text-sm font-semibold">Auch speichern als</span>
            <Chips
              value={saveAs}
              options={[
                { id: '', label: 'Nicht speichern' },
                { id: 'liste', label: 'Liste' },
                { id: 'rezept', label: 'Rezept' },
              ]}
              onChange={(id) => setSaveAs(id as typeof saveAs)}
            />
            {saveAs && (
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={saveAs === 'liste' ? 'Name der Liste, z. B. Regal bauen' : 'Name des Rezepts, z. B. Gemüsequiche'}
                aria-label={saveAs === 'liste' ? 'Name der Liste' : 'Name des Rezepts'}
                className={inputClass}
              />
            )}
          </div>
        )}

        <div className="flex gap-2">
          {saveAs && (
            <Button variant="secondary" onClick={() => run(false)} disabled={chosen.length === 0 || missingName}>
              Nur speichern
            </Button>
          )}
          <Button onClick={() => run(true)} disabled={chosen.length === 0 || missingName} className="flex-1">
            {chosen.length ? `${chosen.length} hinzufügen` : 'Hinzufügen'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
