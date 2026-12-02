import type { Level, Repeat } from '../../lib/db'
import { addDays, endOfMonth, endOfWeek, endOfYear, fromISO, toISO, today } from '../../lib/dates'
import { endOfNextWeek } from './horizons'
import { parseBulk } from '../../lib/parse'

/*
 * Text-Import für To-dos und Ziele mit Unterzielen (ImportSheet.tsx). Format, eine Angabe pro Zeile:
 *
 *   # Masterarbeit                         → Kategorie für alle folgenden Zeilen
 *   Ziel: Masterarbeit abgeben · bis 31.03.2027
 *   - Kapitel 1 schreiben                  → Unterziel (direkt unter „Ziel:“, bis zur nächsten Leerzeile)
 *   Literatur sichten · morgen · 10:00–11:30 · wichtig   → To-do, mit dem Ziel darüber verknüpft (bis zur nächsten #- oder Ziel:-Zeile)
 *   Wäsche · samstag · wöchentlich
 *   Kaufen: 2 m Klebeband, Holzleim         → Einkaufsliste (unter einem Ziel mit ihm verknüpft)
 *   Kaufen:                                → … oder als Block: jede Zeile darunter ein Artikel, bis zur Leerzeile
 *   > Notiz zur Zeile darüber
 *
 * Angaben nach „·“ oder „|“, Reihenfolge egal. Nicht Erkanntes bleibt im Titel und wird in der Vorschau markiert.
 */

export interface ImportTodo {
  kind: 'todo'
  key: string
  title: string
  /** Name der Kategorie (wird beim Übernehmen angelegt, falls neu) */
  category?: string
  due?: string
  fixed?: boolean
  start?: string
  end?: string
  level?: Level
  repeat?: Repeat
  note?: string
  /** `key` des Ziels darüber im Text – das To-do wird mit ihm verknüpft */
  goalKey?: string
  unknown: string[]
}

export interface ImportGoal {
  kind: 'goal'
  key: string
  title: string
  category?: string
  targetDate?: string
  subgoals: string[]
  note?: string
  unknown: string[]
}

/** Artikel für die Einkaufsliste */
export interface ImportShop {
  kind: 'shop'
  key: string
  /** Produktname */
  title: string
  quantity: string
  goalKey?: string
  /** Notizen gibt es an Einkaufsartikeln nicht – `>`-Zeilen danach werden ignoriert */
  note?: string
  unknown: string[]
}

export type ImportItem = ImportTodo | ImportGoal | ImportShop

const SHOP = /^(?:kaufen|einkauf|einkaufen|besorgen)\s*:\s*(.*)$/i

const WEEKDAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag']

const LEVELS: Record<string, Level> = { leicht: 'leicht', mittel: 'mittel', wichtig: 'wichtig' }

const REPEATS: Record<string, Repeat> = {
  täglich: 'tag',
  taeglich: 'tag',
  'jeden tag': 'tag',
  wöchentlich: 'woche',
  woechentlich: 'woche',
  'jede woche': 'woche',
  'alle 2 wochen': 'zweiwochen',
  'alle zwei wochen': 'zweiwochen',
  zweiwöchentlich: 'zweiwochen',
  zweiwoechentlich: 'zweiwochen',
  '14-tägig': 'zweiwochen',
  '14-taegig': 'zweiwochen',
  monatlich: 'monat',
  'jeden monat': 'monat',
  vierteljährlich: 'quartal',
  vierteljaehrlich: 'quartal',
  quartalsweise: 'quartal',
  halbjährlich: 'halbjahr',
  halbjaehrlich: 'halbjahr',
  jährlich: 'jahr',
  jaehrlich: 'jahr',
  'jedes jahr': 'jahr',
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Gültiges Datum aus Tag/Monat/Jahr; ohne Jahr das nächste Vorkommen ab heute. */
function makeDate(d: number, m: number, y?: number) {
  const t = today()
  let year = y === undefined ? +t.slice(0, 4) : y < 100 ? 2000 + y : y
  const iso = (yy: number) => `${yy}-${pad(m)}-${pad(d)}`
  if (y === undefined && iso(year) < t) year++
  const out = iso(year)
  // 31.02. o. Ä. abfangen: Rundreise über Date muss dasselbe Datum ergeben
  return toISO(fromISO(out)) === out ? out : undefined
}

type DateHit = { due?: string; fixed?: boolean }

/** „heute“, „morgen“, „diese Woche“, „bis 15.12.“, „am 4.1.2027“, „Freitag“, „2026-12-24“ … */
export function parseDate(token: string): DateHit | undefined {
  const s = token.toLowerCase().replace(/\s+/g, ' ').trim()
  const t = today()
  const fixedDays: Record<string, number> = { heute: 0, morgen: 1, übermorgen: 2, uebermorgen: 2 }
  if (s in fixedDays) return { due: addDays(t, fixedDays[s]), fixed: true }
  const ranges: Record<string, () => string | undefined> = {
    'diese woche': () => endOfWeek(),
    'nächste woche': endOfNextWeek,
    'naechste woche': endOfNextWeek,
    'diesen monat': () => endOfMonth(),
    'dieser monat': () => endOfMonth(),
    'dieses jahr': () => endOfYear(),
    'ohne termin': () => undefined,
  }
  if (s in ranges) return { due: ranges[s](), fixed: false }

  const prefix = s.match(/^(bis|am|ab)\s+(.*)$/)
  const until = prefix?.[1] === 'bis'
  const rest = prefix ? prefix[2] : s

  const de = rest.match(/^(\d{1,2})\.(\d{1,2})\.?(\d{2}|\d{4})?$/)
  if (de) {
    const due = makeDate(+de[1], +de[2], de[3] ? +de[3] : undefined)
    return due ? { due, fixed: !until } : undefined
  }
  const iso = rest.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (iso) {
    const due = makeDate(+iso[3], +iso[2], +iso[1])
    return due ? { due, fixed: !until } : undefined
  }
  const wd = WEEKDAYS.indexOf(rest)
  if (wd >= 0) {
    // Nächstes Vorkommen, heute eingeschlossen
    const diff = (wd - fromISO(t).getDay() + 7) % 7
    return { due: addDays(t, diff), fixed: !until }
  }
  return undefined
}

/** „10:00“, „9 Uhr“, „9–11“, „9:30-11 Uhr“ → Beginn und optional Ende (HH:MM). */
export function parseTime(token: string): { start: string; end?: string } | undefined {
  const s = token.toLowerCase().replace(/\s+/g, '')
  const m = s.match(/^(?:von)?(\d{1,2})(?::(\d{2}))?(?:uhr)?(?:(?:-|–|bis)(\d{1,2})(?::(\d{2}))?(?:uhr)?)?$/)
  // Eine nackte Zahl („3“) ist keine Uhrzeit – es braucht Doppelpunkt, „Uhr“ oder einen Bereich
  if (!m || !(s.includes(':') || s.includes('uhr') || m[3] !== undefined)) return undefined
  const hm = (h: string, min?: string) => (+h <= 23 && +(min ?? 0) <= 59 ? `${pad(+h)}:${pad(+(min ?? 0))}` : undefined)
  const start = hm(m[1], m[2])
  if (!start) return undefined
  const end = m[3] !== undefined ? hm(m[3], m[4]) : undefined
  return { start, end: end && end > start ? end : undefined }
}

const BULLET = /^(?:[-*•–]|\d+[.)])\s+/
const CHECKBOX = /^\[[ xX]?\]\s*/
const HASHTAG = /#([\p{L}\p{N}_-]+)/u

/** Text in To-dos und Ziele zerlegen. */
export function parseImport(text: string): ImportItem[] {
  const items: ImportItem[] = []
  let category: string | undefined
  // Offenes Ziel: „- …“-Zeilen darunter sind Unterziele, bis zur nächsten Leerzeile
  let goal: ImportGoal | undefined
  // Ziel, mit dem folgende To-dos verknüpft werden – gilt bis zur nächsten Kategorie oder zum nächsten Ziel
  let linked: ImportGoal | undefined
  let last: ImportItem | undefined
  // „Kaufen:“ allein auf der Zeile: alles darunter bis zur Leerzeile sind Einkaufsartikel
  let shopBlock = false
  let n = 0
  // Einzeilig („Kaufen: Leim, Schrauben“) ist das Komma eine Aufzählung, im Block ein Hinweis („Zwiebel, gehackt“)
  const pushShop = (text: string, commaList: boolean) => {
    for (const e of parseBulk(text, commaList)) {
      items.push({ kind: 'shop', key: `s${n++}`, title: e.name, quantity: e.quantity, goalKey: linked?.key, unknown: [] })
    }
    last = undefined
  }

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) {
      goal = undefined
      shopBlock = false
      continue
    }
    // Notiz zur vorigen Zeile
    if (line.startsWith('>')) {
      const note = line.replace(/^>\s?/, '')
      if (last) last.note = last.note ? `${last.note}\n${note}` : note
      continue
    }
    // Kategorie-Überschrift
    if (line.startsWith('#')) {
      category = line.replace(/^#+\s*/, '').trim() || undefined
      if (category && /^(ohne|ohne kategorie|keine)$/i.test(category)) category = undefined
      goal = linked = undefined
      shopBlock = false
      continue
    }
    // Ziel
    const goalMatch = line.match(/^ziel\s*:\s*(.+)$/i)
    if (goalMatch) {
      const [head, ...tokens] = goalMatch[1].split(/\s*[·|]\s*/)
      const g: ImportGoal = { kind: 'goal', key: `g${n++}`, title: head.trim(), category, subgoals: [], unknown: [] }
      for (const tok of tokens.filter(Boolean)) {
        const d = parseDate(tok)
        if (d?.due) g.targetDate = d.due
        else g.unknown.push(tok)
      }
      if (g.unknown.length) g.title = [g.title, ...g.unknown].join(' · ')
      items.push(g)
      goal = linked = last = g
      shopBlock = false
      continue
    }
    // Einkaufsartikel
    const shop = line.match(SHOP)
    if (shop) {
      goal = undefined
      if (shop[1].trim()) pushShop(shop[1], true)
      else shopBlock = true
      continue
    }
    if (shopBlock) {
      pushShop(line, false)
      continue
    }
    const content = line.replace(BULLET, '').replace(CHECKBOX, '').trim()
    if (!content) continue
    // Unterziel
    if (goal && BULLET.test(line)) {
      goal.subgoals.push(content)
      continue
    }
    goal = undefined
    const todo = parseTodo(content, category, `t${n++}`)
    if (linked) todo.goalKey = linked.key
    items.push((last = todo))
  }
  return items.filter((i) => i.title)
}

function parseTodo(content: string, category: string | undefined, key: string): ImportTodo {
  const [head, ...tokens] = content.split(/\s*[·|]\s*/)
  const todo: ImportTodo = { kind: 'todo', key, title: head.trim(), category, unknown: [] }
  for (const tok of tokens.filter(Boolean)) {
    const low = tok.toLowerCase().trim()
    const d = parseDate(tok)
    const time = !d && parseTime(tok)
    if (d) Object.assign(todo, d)
    else if (time) Object.assign(todo, time)
    else if (low in LEVELS) todo.level = LEVELS[low]
    else if (low in REPEATS) todo.repeat = REPEATS[low]
    else todo.unknown.push(tok)
  }
  // „#Kategorie“ im Titel geht vor der Überschrift
  const tag = todo.title.match(HASHTAG)?.[1]
  if (tag) {
    todo.category = tag
    todo.title = todo.title.replace(new RegExp(HASHTAG.source, 'gu'), '').replace(/\s+/g, ' ').trim()
  }
  if (todo.unknown.length) todo.title = [todo.title, ...todo.unknown].join(' · ')
  // Wiederholung oder Uhrzeit brauchen einen Tag – ohne Angabe heute
  if ((todo.repeat || todo.start) && !todo.due) Object.assign(todo, { due: today(), fixed: true })
  // Uhrzeit nur bei festem Tag (Zeiträume haben keine)
  if (todo.start && !todo.fixed && !todo.repeat) {
    delete todo.start
    delete todo.end
  }
  if (!todo.due) delete todo.fixed
  return todo
}
