const UNIT = '(?:g|kg|ml|l|x|stk\\.?|stück|pck\\.?|packung(?:en)?|dosen?|bund|flaschen?|becher|gläser|glas|el|tl)'
const LEADING = new RegExp(`^(\\d+(?:[.,]\\d+)?\\s*${UNIT}?)\\s+(.+)$`, 'i')

/** „500 g Mehl“ → { quantity: "500 g", name: "Mehl" }; „Mehl“ → { quantity: "", name: "Mehl" } */
export function parseEntry(input: string): { name: string; quantity: string } {
  const text = input.trim().replace(/\s+/g, ' ')
  const m = text.match(LEADING)
  if (m) return { quantity: m[1].trim(), name: capitalize(m[2]) }
  return { quantity: '', name: capitalize(text) }
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// ---------- Eingefügte Listen (z. B. Zutaten oder Materialien aus einem Rezept) ----------

const BULK_UNIT =
  String.raw`(?:g|gr|kg|mg|ml|cl|dl|l|cm|mm|m|x|stk\.?|stück|pck\.?|päckchen|packung(?:en)?|pkg\.?|dosen?|bund|flaschen?|becher|gläser|glas|el|tl|msp\.?|prisen?|zehen?|scheiben?|tassen?|handvoll|rollen?|beutel|tüten?|kugeln?|würfel|blätter|blatt|zweige?|stangen?|köpfe?|kopf|paar|sets?|meter|liter|gramm|kilo)`
const NUMBER = String.raw`(?:ca\.?\s*)?(?:\d+(?:[.,/]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?|[½¼¾⅓⅔])`
const BULK_LEADING = new RegExp(String.raw`^(${NUMBER}\s*${BULK_UNIT}?\.?)\s+(.+)$`, 'i')
const BULK_TRAILING = new RegExp(String.raw`^(.+?)\s*[:–—-]?\s+(${NUMBER}\s*${BULK_UNIT}?\.?)$`, 'i')
const WORD_QTY = /^(etwas|einige|ein paar|eine? (?:prise|handvoll|bund|dose|packung|zehe|tasse|flasche))\s+(.+)$/i
const HEADINGS = /^(zutaten|materialien?|material|einkaufsliste|einkauf|werkzeug(?:e)?|du brauchst|benötigt|liste)$/i
const FILLER = /\s*\b(nach (?:geschmack|belieben|bedarf)|zum (?:bestreuen|garnieren|anbraten|servieren)|optional|oder mehr)\b\.?/gi

export interface BulkEntry {
  name: string
  quantity: string
}

/** Eine Zeile → Produkt + Menge; Aufzählungszeichen, Hinweise in Klammern und nach dem Komma fallen weg. */
function parseBulkLine(line: string): BulkEntry | undefined {
  let s = line
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*(?:[-*•·–—]|\d+[.)]|\[[ xX]?\])\s+/, '')
    .replace(/^\s*\[[ xX]?\]\s*/, '')
    .trim()
  if (!s || s.startsWith('#') || s.endsWith(':') || HEADINGS.test(s)) return undefined
  // Klammern: eine Menge darin wird übernommen („Mehl (200 g)“), sonst ist es ein Hinweis
  let inParens = ''
  s = s.replace(/\s*\(([^)]*)\)/g, (_, inner: string) => {
    if (!inParens && new RegExp(`^${NUMBER}`, 'i').test(inner.trim())) inParens = inner.trim()
    return ''
  })
  // Nach dem Komma steht meist die Zubereitung („Zwiebel, fein gehackt“)
  s = s.split(/\s*[,;]\s*/)[0].replace(FILLER, '').replace(/\s+/g, ' ').trim()
  if (!s) return undefined

  let quantity = ''
  let name = s
  const lead = s.match(BULK_LEADING)
  const trail = !lead && s.match(BULK_TRAILING)
  const word = !lead && !trail && s.match(WORD_QTY)
  if (lead) [quantity, name] = [lead[1], lead[2]]
  else if (trail) [name, quantity] = [trail[1], trail[2]]
  else if (word) [quantity, name] = [word[1], word[2]]
  quantity = (quantity || inParens).replace(/\s+/g, ' ').trim()
  name = name.replace(/^(?:von|vom|der|die|das)\s+/i, '').replace(/[.:]$/, '').trim()
  if (!name || name.length > 60) return undefined
  return { name: capitalize(name), quantity }
}

/**
 * Eingefügten Text in einzelne Produkte zerlegen: eine Zeile pro Produkt, „Salz und Pfeffer“ wird geteilt,
 * eine einzelne Zeile mit Kommas ist eine Aufzählung. Gleiche Produkte werden zusammengefasst.
 */
export function parseBulk(text: string, commaList = true): BulkEntry[] {
  let lines = text.split(/\r?\n/).filter((l) => l.trim())
  // `commaList: false` – Komma ist ein Hinweis („Zwiebel, gehackt“), keine Aufzählung
  if (commaList && lines.length === 1 && /[,;]/.test(lines[0])) lines = lines[0].split(/\s*[,;]\s*/)
  const out: BulkEntry[] = []
  for (const line of lines) {
    // „Salz und Pfeffer“, „Schrauben & Dübel“ → zwei Produkte
    const parts = line.split(/\s+(?:und|&|\+)\s+/i)
    for (const part of parts) {
      const e = parseBulkLine(part)
      if (!e) continue
      const same = out.find((x) => x.name.toLowerCase() === e.name.toLowerCase())
      if (!same) out.push(e)
      else if (e.quantity) same.quantity = same.quantity ? `${same.quantity} + ${e.quantity}` : e.quantity
    }
  }
  return out
}
