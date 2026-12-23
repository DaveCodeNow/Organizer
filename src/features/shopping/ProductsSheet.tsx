import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { addToList, db, deleteItem, deleteProduct, type ListItem, type Product } from '../../lib/db'
import { CATEGORIES } from '../../lib/categories'
import { suggestProducts } from '../../lib/products'
import { CheckCircle, IconButton, Sheet, inputClass } from '../../components/ui'
import { toast } from '../../components/Toast'
import { ProductSheet } from './ProductSheet'
import { useLongPress } from '../../lib/useLongPress'

const norm = (s: string) => s.trim().toLowerCase()

/**
 * Alle gemerkten Produkte nach Supermarkt-Kategorie. Tippen setzt ein Produkt auf die Liste bzw. nimmt es wieder
 * herunter; über den Papierkorb lassen sich vertippte Produkte („Toamten“) dauerhaft entfernen.
 * Langes Drücken (bzw. Rechtsklick) öffnet Preis und Kategorie – bewusst etwas versteckt.
 */
export function ProductsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const products = useLiveQuery(() => db.products.toArray(), [], [] as Product[])
  const openItems = useLiveQuery(() => db.listItems.filter((i) => !i.checked).toArray(), [], [] as ListItem[])
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Product | null>(null)

  if (!open) return null

  const onList = new Map(openItems.map((i) => [norm(i.name), i]))
  const shown = query.trim() ? suggestProducts(products, query, Infinity) : products
  const groups = CATEGORIES.map((c) => ({
    ...c,
    items: shown.filter((p) => p.category === c.id).sort((a, b) => a.name.localeCompare(b.name, 'de')),
  })).filter((g) => g.items.length > 0)

  const toggle = (p: Product) => {
    const item = onList.get(norm(p.name))
    return item ? deleteItem(item.id) : addToList([{ name: p.name, category: p.category }])
  }

  const remove = async (p: Product) => {
    await deleteProduct(p.id)
    toast(`„${p.name}“ aus den Produkten gelöscht`)
  }

  const close = () => {
    setQuery('')
    onClose()
  }

  return (
    <Sheet open onClose={close} title="Produkte">
      <div className="space-y-5 pt-1 pb-2">
        {products.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">
            Noch keine Produkte. Alles, was du auf die Einkaufsliste setzt oder in Rezepten und Listen einträgst, landet automatisch hier.
          </p>
        ) : (
          <>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Produkt suchen" aria-label="Produkte suchen" className={inputClass} />
            <p className="-mt-2 text-sm text-muted">
              Tippe auf ein Produkt, um es auf die Liste zu setzen. Gedrückt halten ändert die Kategorie, der Papierkorb löscht vertippte Produkte.
            </p>
          </>
        )}

        {products.length > 0 && groups.length === 0 && <p className="py-4 text-center text-sm text-muted">Nichts gefunden.</p>}

        {groups.map((g) => (
          <section key={g.id}>
            <h3 className="mb-2.5 flex items-center gap-2 font-serif text-[17px] leading-[1.1] font-[600]">
              <g.icon size={17} className="text-brand" />
              {g.label}
            </h3>
            <ul className="overflow-hidden rounded-3xl bg-bg">
              {g.items.map((p) => (
                <ProductRow
                  key={p.id}
                  product={p}
                  listed={onList.has(norm(p.name))}
                  onToggle={() => toggle(p)}
                  onLongPress={() => setEditing(p)}
                  onDelete={() => remove(p)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {editing && <ProductSheet name={editing.name} category={editing.category} onClose={() => setEditing(null)} />}
    </Sheet>
  )
}

function ProductRow({
  product,
  listed,
  onToggle,
  onLongPress,
  onDelete,
}: {
  product: Product
  listed: boolean
  onToggle: () => void
  onLongPress: () => void
  onDelete: () => void
}) {
  const press = useLongPress(onLongPress)
  return (
    <li className="flex items-center border-b border-line/70 pr-2 last:border-0">
      <button
        type="button"
        {...press.handlers}
        onClick={() => !press.consumed() && onToggle()}
        aria-pressed={listed}
        className="flex min-h-12 min-w-0 flex-1 touch-manipulation items-center gap-3 py-2 pl-4 text-left select-none [-webkit-touch-callout:none]"
      >
        <CheckCircle checked={listed} small />
        <span className="truncate text-[15px]">{product.name}</span>
      </button>
      <IconButton label={`${product.name} aus den Produkten löschen`} tone="danger" onClick={onDelete}>
        <Trash2 size={17} />
      </IconButton>
    </li>
  )
}
