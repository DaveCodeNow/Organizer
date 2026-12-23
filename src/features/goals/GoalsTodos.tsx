import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChartNoAxesColumn, ClipboardList, ClipboardPaste, Funnel, MoreHorizontal, Palette, Shapes, Signal, Sparkles, Target } from 'lucide-react'
import { db } from '../../lib/db'
import { startOfWeek, today } from '../../lib/dates'
import { IconButton, MenuItem, PageHeader, Segmented, Sheet, Switch } from '../../components/ui'
import { Todos } from './Todos'
import { Goals } from './Goals'
import { Habits } from './Habits'
import { CategoryManager } from './CategoryManager'
import { CategoriesContext, useCategoriesQuery } from './categories'
import { ReportSheet } from './PointsUI'
import { LEVELS, LEVEL_POINTS, updatePointsSettings, usePointsSettings } from './points'
import { GoalInput } from './GoalInput'
import { isPlanned } from './repeat'
import { TodoTemplatesSheet } from './TodoTemplates'
import { ImportSheet } from './ImportSheet'
import { FilterSheet, NO_FILTER, applyGoalCategories, isFiltering, setSharedFilter, useSharedFilter } from './goalLinks'

const VIEWS = [
  { id: 'todos', label: 'To-dos' },
  { id: 'goals', label: 'Ziele' },
  { id: 'habits', label: 'Habits' },
] as const
type View = (typeof VIEWS)[number]['id']
const isView = (v: unknown): v is View => VIEWS.some((x) => x.id === v)

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {}
}

export default function GoalsTodos() {
  const [view, setView] = useState<View>(() => {
    const v = read('goalsView')
    return isView(v) ? v : 'todos'
  })
  const [managing, setManaging] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  // Filter nach Zielen/Kategorien – geteilt mit der Einkaufsliste, bewusst nicht gespeichert (Neustart = kein Filter)
  const filter = useSharedFilter()
  const setFilter = setSharedFilter
  const [filterOpen, setFilterOpen] = useState(false)
  const filtering = isFiltering(filter)
  // Signal statt Rauschen: nur wichtige To-dos (2–3 Punkte oder von Hand markiert) – wie der Filter nicht gespeichert
  const [signalOnly, setSignalOnly] = useState(false)
  const [report, setReport] = useState<string | null>(null)
  // Farbmodus (Kategorien farbig hinterlegt) – nur pro Gerät gemerkt
  const [colors, setColors] = useState(() => read('todos:colors') === '1')
  const toggleColors = () => {
    setColors(!colors)
    write('todos:colors', colors ? null : '1')
  }
  const points = usePointsSettings()
  const cats = useCategoriesQuery()
  // Verknüpfte To-dos ohne Kategorie bekommen die ihres Ziels (auch nachträglich für ältere Einträge)
  useEffect(() => {
    void applyGoalCategories()
  }, [])

  const t = today()
  const subtitle = useLiveQuery(async () => {
    const open = await db.todos.filter((x) => !x.done && !x.archived && !x.aside && !isPlanned(x, t)).toArray()
    const due = open.filter((x) => x.due && x.due <= t).length
    const goals = await db.goals.filter((g) => !g.done).count()
    return `${due ? `${due} fällig` : `${open.length} offen`} · ${goals} ${goals === 1 ? 'Ziel' : 'Ziele'}`
  }, [t])

  const changeView = (v: View) => {
    setView(v)
    write('goalsView', v)
  }

  return (
    <CategoriesContext.Provider value={cats}>
      <PageHeader
        title={<>Ziele &amp; <em>To-dos</em></>}
        subtitle={subtitle}
        action={
          <div className="flex gap-2">
            {view === 'todos' && (
              <>
                <IconButton label={filtering ? 'Filter ändern' : 'Filtern'} tone={filtering ? 'brand' : 'plain'} onClick={() => setFilterOpen(true)}>
                  <Funnel size={18} />
                </IconButton>
                <IconButton
                  label={signalOnly ? 'Alle To-dos zeigen' : 'Nur wichtige To-dos'}
                  tone={signalOnly ? 'brand' : 'plain'}
                  onClick={() => setSignalOnly(!signalOnly)}
                >
                  <Signal size={18} />
                </IconButton>
                <IconButton label="Vorlagen" onClick={() => setTemplatesOpen(true)}>
                  <ClipboardList size={19} />
                </IconButton>
              </>
            )}
            <IconButton label="Kategorien verwalten" onClick={() => setManaging(true)}>
              <Shapes size={19} />
            </IconButton>
            <IconButton label="Mehr" onClick={() => setMenuOpen(true)}>
              <MoreHorizontal size={20} />
            </IconButton>
          </div>
        }
      />
      <div className="space-y-3 px-5 pb-2">
        <Segmented value={view} options={VIEWS} onChange={changeView} />
      </div>
      {view === 'todos' && (
        <Todos onReport={setReport} colors={colors} filter={filter} signalOnly={signalOnly} onClearSignal={() => setSignalOnly(false)} onEditFilter={() => setFilterOpen(true)} onClearFilter={() => setFilter(NO_FILTER)} />
      )}
      {view === 'goals' && (
        <Goals
          category={null}
          // „3 offene To-dos“ am Ziel → To-do-Ansicht, gefiltert auf dieses Ziel
          onShowTodos={(goal) => {
            setFilter({ goals: [goal], cats: [] })
            changeView('todos')
          }}
        />
      )}
      {filterOpen && <FilterSheet value={filter} onChange={setFilter} onClose={() => setFilterOpen(false)} />}
      {view === 'habits' && <Habits category={null} />}
      {templatesOpen && <TodoTemplatesSheet colors={colors} onClose={() => setTemplatesOpen(false)} />}
      {managing && <CategoryManager onClose={() => setManaging(false)} />}
      {importOpen && <ImportSheet onClose={() => setImportOpen(false)} />}
      <ReportSheet week={report} onClose={() => setReport(null)} />

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Ziele & To-dos">
        <div className="space-y-1 pb-2">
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
              <span className="block text-xs font-normal text-muted">Kategorien in Pastelltönen hinterlegt</span>
            </span>
            <Switch on={colors} />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={points.enabled}
            onClick={() => updatePointsSettings({ enabled: !points.enabled })}
            className="flex w-full items-center gap-3 rounded-full px-4 py-3.5 text-left text-[15px] font-medium transition hover:bg-bg"
          >
            <Sparkles size={20} className="shrink-0 text-brand" />
            <span className="flex-1">
              Punkte für To-dos
              <span className="block text-xs font-normal text-muted">Beim Anlegen wählbar: {LEVELS.map((l) => `${l.label} ${LEVEL_POINTS[l.id]}`).join(' · ')}</span>
            </span>
            <Switch on={points.enabled} />
          </button>
          <MenuItem
            icon={<ClipboardPaste size={20} />}
            label="To-dos und Ziele importieren"
            onClick={() => {
              setMenuOpen(false)
              setImportOpen(true)
            }}
          />
          {points.enabled && (
            <>
              <div className="flex items-center gap-3 px-4 py-2">
                <Target size={20} className="shrink-0 text-brand" />
                <span className="flex-1 text-[15px] font-medium">
                  Wochenziel
                  <span className="block text-xs font-normal text-muted">Punkte pro Woche, alle Kategorien</span>
                </span>
                <GoalInput value={points.weeklyGoal} onChange={(n) => updatePointsSettings({ weeklyGoal: n })} label="Wochenziel in Punkten" />
              </div>
              <MenuItem
                icon={<Shapes size={20} />}
                label="Wochenziele pro Kategorie"
                onClick={() => {
                  setMenuOpen(false)
                  setManaging(true)
                }}
              />
              <MenuItem
                icon={<ChartNoAxesColumn size={20} />}
                label="Wochenrückblicke"
                onClick={() => {
                  setMenuOpen(false)
                  setReport(startOfWeek())
                }}
              />
            </>
          )}
        </div>
      </Sheet>
    </CategoriesContext.Provider>
  )
}
