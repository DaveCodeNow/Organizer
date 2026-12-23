import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, Bookmark, ChevronLeft, ChevronRight, MoreHorizontal, Plus, Trash2, BookmarkPlus, ListX, Eraser, ShoppingBasket, CircleCheck, ClipboardPaste, Funnel, ListPlus, Palette, Rows3, Target, type LucideIcon } from 'lucide-react'
import { SymbolIcon } from '../../components/icons'
import { addToList, clearChecked, clearList, countOf, db, deleteItem, migrateDrogerie, quantityText, saveListAsTemplate, setItemCount, toggleItem, type ListItem, type Product, type Recipe } from '../../lib/db'
import { likelyTypo } from '../../lib/products'
import { CATEGORIES } from '../../lib/categories'
import { parseEntry } from '../../lib/parse'
import { Button, CheckCircle, EmptyState, IconButton, MenuItem, PageHeader, Sheet, Switch, inputClass } from '../../components/ui'
import { toast } from '../../components/Toast'
import { confirmDialog } from '../../components/Confirm'
import { RecipesSheet } from './RecipesSheet'
import { TemplatesSheet } from './TemplatesSheet'
import { ProductsSheet } from './ProductsSheet'
import { ProductSuggestions } from './ProductSuggestions'
import { PasteSheet } from './PasteSheet'
import { euro } from '../overview/costs'
import { ProductSheet } from './ProductSheet'
import { useLongPress } from '../../lib/useLongPress'
import { PriceSheet, useListPrices } from './PriceSheet'
import { CategoriesContext, useCategoriesQuery } from '../goals/categories'
import { FilterBar, FilterSheet, NO_FILTER, isFiltering, setSharedFilter, useSharedFilter } from '../goals/goalLinks'

// Darstellung der Liste: nach Kategorien gruppiert (Überschriften) oder kompakt (eine Liste, Kategorie als Icon).
// Bewusst nur lokal im Gerät gespeichert – bleibt über Neustart und Abmelden hinweg erhalten.
type ListView = 'grouped' | 'compact'
const VIEW_KEY = 'shopping:view'
function readView(): ListView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'compact' ? 'compact' : 'grouped'
  } catch {
    return 'grouped'
  }
}

// Farbmodus: Einträge in einem Pastellton je Kategorie. Ebenfalls nur pro Gerät gemerkt.
const COLOR_KEY = 'shopping:colors'
function readColors() {
  try {
    return localStorage.getItem(COLOR_KEY) === '1'
  } catch {
    return false
  }
}

export default function ShoppingList() {
  const allItems = useLiveQuery(() => db.listItems.toArray(), [])
  // Filter nach Zielen/Kategorien – derselbe wie in den To-dos. Ein Artikel passt, wenn sein Ziel gewählt ist
  // oder die Kategorie seines Ziels (Artikel selbst haben nur Supermarkt-Kategorien).
  const filter = useSharedFilter()
  const filtering = isFiltering(filter)
  const [filterOpen, setFilterOpen] = useState(false)
  const goalCats = useCategoriesQuery()
  const recipes = useLiveQuery(() => db.recipes.orderBy('name').toArray(), [])
  // Titel der Ziele, für die dezente Markierung an Artikeln mit Ziel
  const goals = useLiveQuery(async () => new Map((await db.goals.toArray()).map((g) => [g.id, g])), [])
  /** Ziel eines Artikels: Titel + Symbol seiner Kategorie (für die dezente Markierung) */
  const goalOf = (i: ListItem) => {
    const g = i.goal ? goals?.get(i.goal) : undefined
    return g && { title: g.title, emoji: goalCats.find((c) => c.id === g.category)?.emoji }
  }
  const items = useMemo(() => {
    if (!filtering || !allItems) return allItems
    return allItems.filter((i) => {
      if (!i.goal) return false
      const cat = goals?.get(i.goal)?.category
      return filter.goals.includes(i.goal) || (!!cat && filter.cats.includes(cat))
    })
  }, [allItems, filtering, filter, goals])
  const [text, setText] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [recipesOpen, setRecipesOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [productsOpen, setProductsOpen] = useState(false)
  const [pasteOpen, setPasteOpen] = useState(false)
  // Langes Drücken auf einen Eintrag: Preis und Kategorie
  const [recat, setRecat] = useState<ListItem | null>(null)
  const [pricesOpen, setPricesOpen] = useState(false)
  // Summe über die ganze Liste (offen + im Wagen), unabhängig vom Filter
  const prices = useListPrices(allItems)
  const [view, setView] = useState<ListView>(readView)
  const compact = view === 'compact'
  const [colors, setColors] = useState(readColors)
  const toggleColors = () => {
    setColors(!colors)
    try {
      localStorage.setItem(COLOR_KEY, colors ? '0' : '1')
    } catch {}
  }
  useEffect(() => {
    void migrateDrogerie()
  }, [])
  const toggleView = () => {
    const next: ListView = compact ? 'grouped' : 'compact'
    setView(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {}
  }
  // Rückfrage „Meintest du …?“, wenn ein neues Produkt einem bekannten sehr ähnlich ist
  const [typo, setTypo] = useState<{ entry: { name: string; quantity: string }; suggestion: Product } | null>(null)

  const open = useMemo(() => (items ?? []).filter((i) => !i.checked), [items])
  const done = useMemo(() => (items ?? []).filter((i) => i.checked).sort((a, b) => a.name.localeCompare(b.name)), [items])
  const groups = useMemo(
    () =>
      CATEGORIES.map((c) => ({
        ...c,
        items: open.filter((i) => i.category === c.id).sort((a, b) => a.name.localeCompare(b.name)),
      })).filter((g) => g.items.length > 0),
    [open],
  )

  if (!items || !allItems) return null
  const total = items.length
  // Kopfzeile und Fortschritt beziehen sich immer auf die ganze Liste
  const allDone = allItems.filter((i) => i.checked).length
  // Bei genau einem gefilterten Ziel bekommen neue Artikel dieses Ziel
  const presetGoal = filter.goals.length === 1 ? filter.goals[0] : undefined

  const add = async (entry: { name: string; quantity: string; category?: Product['category'] }) => {
    await addToList([{ ...entry, goal: presetGoal }])
    setText('')
    setTypo(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const entry = parseEntry(text)
    const suggestion = likelyTypo(await db.products.toArray(), entry.name)
    if (suggestion) setTypo({ entry, suggestion })
    else await add(entry)
  }

  const addRecipe = async (r: Recipe) => {
    await addToList(r.ingredients)
    toast(`${r.ingredients.length} Zutaten aus „${r.name}“ hinzugefügt`)
  }

  return (
    <CategoriesContext.Provider value={goalCats}>
      <PageHeader
        title={<>Was <em>fehlt</em>?</>}
        subtitle={
          allItems.length === 0 ? (
            'Was brauchst du?'
          ) : (
            <span className="flex flex-wrap items-center gap-x-2">
              {allDone} von {allItems.length} im Wagen
              {/* Preis des Einkaufs – nur, wenn wenigstens ein Produkt einen Preis hat; antippen → Aufschlüsselung */}
              {prices.priced.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPricesOpen(true)}
                  className="-my-2 flex h-10 items-center rounded-full px-1 font-medium text-ink transition active:scale-95"
                >
                  <span className="rounded-full bg-surface px-3 py-1">
                    {prices.missing.length > 0 && 'ca. '}
                    {euro(prices.total)}
                  </span>
                </button>
              )}
            </span>
          )
        }
        action={
          <div className="flex gap-2">
            {/* Nur sichtbar, wenn es Ziele gibt, für die eingekauft wird – oder wenn schon gefiltert ist */}
            {(filtering || allItems.some((i) => i.goal)) && (
              <IconButton label={filtering ? 'Filter ändern' : 'Nach Ziel filtern'} tone={filtering ? 'brand' : 'plain'} onClick={() => setFilterOpen(true)}>
                <Funnel size={18} />
              </IconButton>
            )}
            <IconButton label="Rezepte" onClick={() => setRecipesOpen(true)}>
              <BookOpen size={19} />
            </IconButton>
            <IconButton label="Gespeicherte Listen" onClick={() => setTemplatesOpen(true)}>
              <Bookmark size={19} />
            </IconButton>
            <IconButton label="Mehr" onClick={() => setMenuOpen(true)}>
              <MoreHorizontal size={20} />
            </IconButton>
          </div>
        }
      />

      {allItems.length > 0 && (
        <div className="mx-5 mb-4 h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${(allDone / allItems.length) * 100}%` }} />
        </div>
      )}

      <form onSubmit={submit} className="sticky top-0 z-30 bg-bg/90 px-5 py-2.5 backdrop-blur-lg">
        <div className="flex gap-2">
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setTypo(null)
            }}
            placeholder="z. B. 2 Avocados oder Milch"
            enterKeyHint="done"
            autoComplete="off"
            className={inputClass}
          />
          <button
            type="submit"
            aria-label="Hinzufügen"
            disabled={!text.trim()}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-surface transition active:scale-95 disabled:opacity-40"
          >
            <Plus size={22} />
          </button>
        </div>
        <div className="mt-2 empty:hidden">
          {typo ? (
            <div className="flex flex-wrap items-center gap-2 rounded-3xl bg-surface px-4 py-3 text-sm">
              <span className="w-full text-muted">„{typo.entry.name}“ ist neu. Meintest du:</span>
              <button
                type="button"
                onClick={() => add({ ...typo.entry, name: typo.suggestion.name, category: typo.suggestion.category })}
                className="h-10 rounded-full bg-brand px-4 font-medium text-surface transition active:scale-95"
              >
                {typo.suggestion.name}
              </button>
              <button type="button" onClick={() => add(typo.entry)} className="h-10 rounded-full px-3 font-medium text-ink/80 transition hover:bg-bg">
                „{typo.entry.name}“ hinzufügen
              </button>
            </div>
          ) : text.trim() ? (
            <ProductSuggestions query={text} onPick={(p, quantity) => add({ name: p.name, quantity, category: p.category })} />
          ) : (
            <div className="-ml-1 flex flex-wrap gap-x-2">
              <button type="button" onClick={() => setProductsOpen(true)} className="flex h-10 items-center gap-1.5 rounded-full px-2 text-sm font-medium text-muted transition hover:text-ink">
                <ListPlus size={16} /> Aus Produkten wählen
              </button>
              {/* Ganze Listen auf einmal, z. B. Zutaten aus einem Rezept */}
              <button type="button" onClick={() => setPasteOpen(true)} className="flex h-10 items-center gap-1.5 rounded-full px-2 text-sm font-medium text-muted transition hover:text-ink">
                <ClipboardPaste size={16} /> Liste einfügen
              </button>
            </div>
          )}
        </div>
      </form>

      {recipes && recipes.length > 0 && (
        <div className="mt-2">
          <p className="px-5 pb-2 text-xs font-medium tracking-wider text-muted uppercase">Rezept hinzufügen</p>
          <div className="flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
            {recipes.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => addRecipe(r)}
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-2 text-sm font-medium transition active:scale-95"
              >
                <SymbolIcon value={r.emoji} size={16} className="text-brand" />
                {r.name}
                <Plus size={14} className="text-brand" />
              </button>
            ))}
          </div>
        </div>
      )}

      {filtering && (
        <div className="mt-3">
          <FilterBar filter={filter} count={open.length} unit={['Artikel', 'Artikel']} onEdit={() => setFilterOpen(true)} onClear={() => setSharedFilter(NO_FILTER)} />
        </div>
      )}

      {filtering && total === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">Keine Artikel für diesen Filter.</p>
      ) : total === 0 ? (
        <EmptyState icon={ShoppingBasket} title="Deine Liste ist leer" text="Füge oben Produkte hinzu, tippe auf ein Rezept oder lade eine gespeicherte Liste." />
      ) : (
        <div className="mt-5 space-y-5 px-5">
          {open.length === 0 && (
            <div className="rounded-3xl bg-brand-soft px-5 py-6 text-center">
              <CircleCheck size={28} strokeWidth={1.75} className="mx-auto text-brand" />
              <p className="mt-2 font-serif text-xl font-[600] text-ink">Alles erledigt</p>
            </div>
          )}

          {compact && groups.length > 0 && (
            // Kompakt: gleiche Sortierung wie gruppiert (Supermarkt-Reihenfolge), aber ohne Überschriften
            <ul className="overflow-hidden rounded-3xl bg-surface">
              {groups.flatMap((g) => g.items.map((i) => <Row key={i.id} item={i} icon={g.icon} tint={colors ? g.tint : undefined} goal={goalOf(i)} onLongPress={() => setRecat(i)} />))}
            </ul>
          )}

          {!compact && groups.map((g) => (
            <section key={g.id}>
              <h2 className="mb-2.5 flex items-center gap-2 font-serif text-[17px] leading-[1.1] font-[600]">
                <g.icon size={17} className="text-brand" />
                {g.label}
              </h2>
              <ul className="overflow-hidden rounded-3xl bg-surface">
                {g.items.map((i) => (
                  <Row key={i.id} item={i} tint={colors ? g.tint : undefined} goal={goalOf(i)} onLongPress={() => setRecat(i)} />
                ))}
              </ul>
            </section>
          ))}

          {done.length > 0 && (
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-serif text-[17px] leading-[1.1] font-[600] text-muted">Im Wagen · {done.length}</h2>
                <button type="button" onClick={() => clearChecked()} className="text-sm font-semibold text-brand">
                  Entfernen
                </button>
              </div>
              <ul className="overflow-hidden rounded-3xl bg-surface/60">
                {done.map((i) => (
                  <Row key={i.id} item={i} onLongPress={() => setRecat(i)} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Liste">
        <div className="space-y-1 pb-2">
          <button
            type="button"
            role="switch"
            aria-checked={compact}
            onClick={toggleView}
            className="flex w-full items-center gap-3 rounded-full px-4 py-3.5 text-left text-[15px] font-medium transition hover:bg-bg"
          >
            <Rows3 size={20} className="shrink-0 text-brand" />
            <span className="flex-1">
              Kompakte Ansicht
              <span className="block text-xs font-normal text-muted">Ohne Überschriften, Kategorie als Icon</span>
            </span>
            <Switch on={compact} />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={colors}
            onClick={toggleColors}
            className="flex w-full items-center gap-3 rounded-full px-4 py-3.5 text-left text-[15px] font-medium transition hover:bg-bg"
          >
            <Palette size={20} className="shrink-0 text-brand" />
            <span className="flex-1">
              Farbmodus
              <span className="block text-xs font-normal text-muted">Produkte in Pastelltönen je Kategorie</span>
            </span>
            <Switch on={colors} />
          </button>
          <MenuItem
            icon={<BookmarkPlus size={20} />}
            label="Als Liste speichern"
            disabled={total === 0}
            onClick={() => {
              setMenuOpen(false)
              setSaveOpen(true)
            }}
          />
          <MenuItem
            icon={<Eraser size={20} />}
            label="Abgehakte entfernen"
            disabled={done.length === 0}
            onClick={() => {
              clearChecked()
              setMenuOpen(false)
            }}
          />
          <MenuItem
            icon={<ListX size={20} />}
            label="Liste komplett leeren"
            danger
            disabled={total === 0}
            onClick={async () => {
              setMenuOpen(false)
              if (await confirmDialog('Wirklich alle Einträge der Einkaufsliste löschen?', 'Leeren')) clearList()
            }}
          />
        </div>
      </Sheet>

      <SaveSheet open={saveOpen} onClose={() => setSaveOpen(false)} />
      <RecipesSheet open={recipesOpen} onClose={() => setRecipesOpen(false)} />
      <TemplatesSheet open={templatesOpen} onClose={() => setTemplatesOpen(false)} />
      <ProductsSheet open={productsOpen} onClose={() => setProductsOpen(false)} />
      {pricesOpen && <PriceSheet prices={prices} colors={colors} onEdit={setRecat} onClose={() => setPricesOpen(false)} />}
      {/* Nach der Aufschlüsselung, damit es beim Antippen dort darüber liegt */}
      {recat && <ProductSheet name={recat.name} category={recat.category} onClose={() => setRecat(null)} />}
      <PasteSheet open={pasteOpen} goal={presetGoal} onClose={() => setPasteOpen(false)} />
      {filterOpen && <FilterSheet value={filter} onChange={setSharedFilter} onClose={() => setFilterOpen(false)} />}
    </CategoriesContext.Provider>
  )
}

/**
 * Eintrag der Liste; mit `icon` (kompakte Ansicht) steht die Kategorie als kleines Icon vor dem Namen.
 * Langes Drücken (bzw. Rechtsklick) öffnet Preis und Kategorie – wie in der Produktauswahl.
 * Die Anzahl (Standard 1) stellen kleine Pfeile ein; im Wagen steht sie nur noch als „2×“.
 */
function Row({ item, icon: Icon, tint, goal, onLongPress }: { item: ListItem; icon?: LucideIcon; tint?: string; goal?: { title: string; emoji?: string }; onLongPress: () => void }) {
  const press = useLongPress(onLongPress)
  const count = countOf(item)
  return (
    <li className={`group flex items-center gap-3 border-b pr-2 pl-4 last:border-0 ${tint ? `${tint} border-surface` : 'border-line/70'}`}>
      <button
        type="button"
        {...press.handlers}
        onClick={() => !press.consumed() && toggleItem(item)}
        className={`flex flex-1 touch-manipulation items-center gap-3 py-2 text-left select-none [-webkit-touch-callout:none] ${Icon ? 'min-h-12' : 'min-h-14'}`}
      >
        <CheckCircle checked={item.checked} />
        {Icon && <Icon size={16} className="shrink-0 text-brand" aria-hidden />}
        <span className={`flex-1 text-[15px] transition ${item.checked ? 'text-muted line-through' : 'font-medium'}`}>
          {item.name}
          {/* Für ein Ziel gekauft: bewusst nur ein kleines, blasses Symbol – das der Kategorie des Ziels (Zielscheibe nur, wenn es keine hat) */}
          {goal && (
            <span title={`Für: ${goal.title}`} aria-label={`Für das Ziel ${goal.title}`} className="ml-1.5 inline-block align-[-1px] text-muted/60">
              {goal.emoji ? <SymbolIcon value={goal.emoji} size={12} /> : <Target size={12} />}
            </span>
          )}
        </span>
        {quantityText(item) && (
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${item.checked ? 'text-muted' : tint ? 'bg-surface/70 text-ink/80' : 'bg-bg text-ink/80'}`}>
            {quantityText(item)}
          </span>
        )}
        {item.checked && count > 1 && <span className="text-xs font-medium text-muted">{count}×</span>}
      </button>
      {!item.checked && (
        <div className="flex items-center" aria-label={`Anzahl ${item.name}`}>
          <button
            type="button"
            aria-label="Weniger"
            disabled={count <= 1}
            onClick={() => setItemCount(item, count - 1)}
            className="grid h-10 w-7 place-items-center rounded-full text-muted transition active:scale-90 disabled:opacity-30"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-4 text-center text-sm font-medium tabular-nums" aria-live="polite">
            {count}
          </span>
          <button
            type="button"
            aria-label="Mehr"
            onClick={() => setItemCount(item, count + 1)}
            className="grid h-10 w-7 place-items-center rounded-full text-muted transition active:scale-90"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      <IconButton label={`${item.name} löschen`} onClick={() => deleteItem(item.id)} tone="danger">
        <Trash2 size={17} />
      </IconButton>
    </li>
  )
}

function SaveSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    await saveListAsTemplate(name)
    toast(`Liste „${name.trim()}“ gespeichert`)
    setName('')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Liste speichern">
      <form onSubmit={submit} className="space-y-4 pt-1 pb-2">
        <p className="text-sm text-muted">Speichere die aktuelle Liste, um sie später mit einem Tipp wieder zu laden.</p>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Wocheneinkauf" className={inputClass} />
        <Button type="submit" disabled={!name.trim()} className="w-full">
          Speichern
        </Button>
      </form>
    </Sheet>
  )
}
