import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { countOf, db, productId, quantityText, type ListItem, type Product } from '../../lib/db'
import { Sheet } from '../../components/ui'
import { CATEGORIES } from '../../lib/categories'
import { euro } from '../overview/costs'

export interface PricedItem {
  item: ListItem
  count: number
  price: number
  sum: number
}

/** Preise der Liste: Stückpreis kommt vom gemerkten Produkt, mal Anzahl. Teuerste zuerst. */
export function useListPrices(items: ListItem[] | undefined) {
  const products = useLiveQuery(() => db.products.toArray(), [], [] as Product[])
  return useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p.price]))
    const priced: PricedItem[] = []
    const missing: ListItem[] = []
    for (const item of items ?? []) {
      const price = byId.get(productId(item.name))
      const count = countOf(item)
      if (price == null) missing.push(item)
      else priced.push({ item, count, price, sum: price * count })
    }
    priced.sort((a, b) => b.sum - a.sum || a.item.name.localeCompare(b.item.name, 'de'))
    missing.sort((a, b) => a.name.localeCompare(b.name, 'de'))
    const total = priced.reduce((s, p) => s + p.sum, 0)
    const inCart = priced.filter((p) => p.item.checked).reduce((s, p) => s + p.sum, 0)
    return { priced, missing, total, inCart }
  }, [items, products])
}

/** Zeile wie in der Liste: im Farbmodus im Pastellton der Kategorie */
const rowClass = (item: ListItem, colors: boolean) => {
  const tint = colors && CATEGORIES.find((c) => c.id === item.category)?.tint
  return `border-b last:border-0 ${tint ? `${tint} border-surface` : 'border-line/70'}`
}

/**
 * Aufschlüsselung des Einkaufs: teuerste Produkte oben; antippen öffnet Preis und Kategorie des Produkts.
 * `colors`: Farbmodus der Einkaufsliste übernehmen.
 */
export function PriceSheet({
  prices,
  colors,
  onEdit,
  onClose,
}: {
  prices: ReturnType<typeof useListPrices>
  colors: boolean
  onEdit: (item: ListItem) => void
  onClose: () => void
}) {
  const { priced, missing, total, inCart } = prices
  return (
    <Sheet open onClose={onClose} title="Dein Einkauf">
      <div className="space-y-5 pt-1 pb-2">
        <div>
          <p className="font-serif text-[34px] leading-[1.1]">
            {missing.length > 0 && <span className="text-[22px] text-muted">ca. </span>}
            {euro(total)}
          </p>
          {inCart > 0 && (
            <p className="mt-1.5 text-sm text-muted">
              {euro(inCart)} im Wagen · {euro(total - inCart)} noch offen
            </p>
          )}
        </div>

        <ul className="overflow-hidden rounded-3xl bg-bg">
          {priced.map(({ item, count, price, sum }) => (
            <li key={item.id} className={rowClass(item, colors)}>
              <button type="button" onClick={() => onEdit(item)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] font-medium ${item.checked ? 'text-muted' : ''}`}>{item.name}</span>
                  <span className="block text-xs text-muted">
                    {count > 1 ? `${count} × ${euro(price)}` : euro(price)}
                    {quantityText(item) && ` · ${quantityText(item)}`}
                    {item.checked && ' · im Wagen'}
                  </span>
                </span>
                <span className="text-[15px] font-medium tabular-nums">{euro(sum)}</span>
              </button>
            </li>
          ))}
        </ul>

        {missing.length > 0 && (
          <section>
            <h3 className="mb-1 font-serif text-[17px] leading-[1.1] font-[600]">Ohne Preis · {missing.length}</h3>
            <p className="mb-2.5 text-sm text-muted">Antippen, um einen Preis einzutragen – oder in der Liste lang drücken.</p>
            <ul className="overflow-hidden rounded-3xl bg-bg">
              {missing.map((item) => (
                <li key={item.id} className={rowClass(item, colors)}>
                  <button type="button" onClick={() => onEdit(item)} className="flex min-h-12 w-full items-center px-4 py-2 text-left text-[15px] text-muted">
                    {item.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  )
}
