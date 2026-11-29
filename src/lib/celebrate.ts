/*
 * Effekte der Abhak-Feier: Ringe, Blättchen, Aufleuchten, fallende Blättchen.
 * Bewusst ohne React – die Teilchen liegen in einer festen Ebene über allem und laufen weiter,
 * auch wenn die abgehakte Zeile schon aus der Liste verschwunden ist.
 * Stärke 0 = ohne Punkte, 1–3 = Punkte der Stufe (LEVEL_POINTS).
 */

export interface Tone {
  /** Pastellton (Fläche) */
  soft: string
  /** kräftige Variante (Haken, Ringe, Blättchen) */
  deep: string
}

export type Strength = 0 | 1 | 2 | 3

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/** Farbe zu einer Tint-Klasse wie `bg-cat-obst`; ohne Kategorie Sand/Salbeigrün. */
export function toneOf(tint: string | undefined): Tone {
  const token = tint?.replace(/^bg-/, '')
  const soft = token && cssVar(`--color-${token}`)
  const deep = token && cssVar(`--color-${token}-deep`)
  return soft && deep ? { soft, deep } : { soft: cssVar('--color-sand') || '#e9d9c4', deep: cssVar('--color-brand') || '#3f5e4b' }
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Kurz vibrieren – nur für die großen Momente (Tag geschafft, Wochenziel). iOS kann das nicht, dann passiert nichts. */
export function vibrate(pattern: number[]) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* nicht unterstützt */
  }
}

/** Mischung zweier Hex-Farben (t = 0 → a, 1 → b); fällt bei anderen Formaten auf a zurück. */
function mix(a: string, b: string, t: number) {
  const hex = (s: string) => (/^#[0-9a-f]{6}$/i.test(s) ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) : undefined)
  const x = hex(a)
  const y = hex(b)
  if (!x || !y) return a
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)

let layer: HTMLDivElement | undefined
function fx() {
  if (!layer || !layer.isConnected) {
    layer = document.createElement('div')
    layer.setAttribute('aria-hidden', 'true')
    Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '70', overflow: 'hidden' })
    document.body.append(layer)
  }
  return layer
}

type Shape = 'ring' | 'dot' | 'leaf'
function particle(shape: Shape, x: number, y: number, color: string) {
  const el = document.createElement('div')
  const base = { position: 'absolute', left: `${x}px`, top: `${y}px`, opacity: '0' }
  if (shape === 'ring') Object.assign(el.style, base, { width: '24px', height: '24px', border: `2px solid ${color}`, borderRadius: '50%' })
  if (shape === 'dot') Object.assign(el.style, base, { width: '5px', height: '5px', borderRadius: '50%', background: color })
  if (shape === 'leaf') Object.assign(el.style, base, { width: '10px', height: '5px', borderRadius: '0 80% 0 80%', background: color })
  fx().append(el)
  return el
}

export const centerOf = (el: Element) => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

/** Weiche Ringe um den Haken: 1 / 1 / 2 / 3 */
export function rings(at: { x: number; y: number }, tone: Tone, s: Strength) {
  const n = [1, 1, 2, 3][s]
  const scale = [2.2, 2.2, 2.7, 3.4][s]
  const duration = [520, 520, 650, 820][s]
  for (let i = 0; i < n; i++) {
    const el = particle('ring', at.x, at.y, tone.deep)
    el.animate(
      [
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 0.75 },
        { transform: `translate(-50%,-50%) scale(${scale})`, opacity: 0 },
      ],
      { duration, delay: i * 150, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' },
    ).onfinish = () => el.remove()
  }
}

/** Blättchen und Pünktchen, die aus dem Haken fliegen. Ab Stufe 2 mit Blättchen, Stufe 3 zusätzlich Karamell. */
export function burst(
  at: { x: number; y: number },
  tone: Tone,
  s: Strength,
  o: { n?: number; dist?: [number, number]; colors?: string[] } = {},
) {
  const n = o.n ?? [4, 4, 10, 18][s]
  const [d0, d1] = o.dist ?? ([[16, 24], [16, 24], [24, 46], [36, 82]] as const)[s]
  const duration = [480, 480, 740, 1150][s]
  const mid = mix(tone.deep, tone.soft, 0.45)
  const colors = o.colors ?? (s === 3 ? [tone.deep, mid, cssVar('--color-caramel') || '#c9a27e'] : s === 2 ? [tone.deep, mid] : [tone.deep])
  for (let i = 0; i < n; i++) {
    const el = particle(s >= 2 && i % 2 === 0 ? 'leaf' : 'dot', at.x, at.y, colors[i % colors.length])
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3)
    const dist = rand(d0, d1)
    const dx = Math.cos(a) * dist
    const dy = Math.sin(a) * dist
    const fall = s >= 2 ? rand(10, 24) : 4
    const rot = rand(-220, 220)
    el.animate(
      [
        { transform: 'translate(-50%,-50%) translate(0px,0px) rotate(0deg) scale(.6)', opacity: 0 },
        { transform: `translate(-50%,-50%) translate(${dx * 0.35}px,${dy * 0.35}px) rotate(${rot * 0.3}deg) scale(1)`, opacity: 1, offset: 0.15 },
        { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) rotate(${rot * 0.8}deg) scale(1)`, opacity: 1, offset: 0.65 },
        { transform: `translate(-50%,-50%) translate(${dx}px,${dy + fall}px) rotate(${rot}deg) scale(.7)`, opacity: 0 },
      ],
      { duration: duration * rand(0.85, 1.15), easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'both' },
    ).onfinish = () => el.remove()
  }
}

/** Zeile kurz im Pastellton aufleuchten lassen (nur „Wichtig“). */
export function glow(el: Element, tone: Tone) {
  el.animate([{ backgroundColor: 'rgba(255,251,245,0)' }, { backgroundColor: tone.soft, offset: 0.3 }, { backgroundColor: 'rgba(255,251,245,0)' }], {
    duration: 1100,
    easing: 'ease-in-out',
  })
}

/** Alles zusammen am Haken: Ringe, Blättchen und bei „Wichtig“ das Aufleuchten der Zeile. */
export function celebrateCheck(check: Element, tone: Tone, s: Strength, row?: Element | null) {
  if (reducedMotion()) return
  const at = centerOf(check)
  rings(at, tone, s)
  burst(at, tone, s)
  if (s === 3 && row) glow(row, tone)
}

/** Fallende Blättchen über die App-Spalte („Heute ist alles erledigt“). */
export function rain(colors: string[]) {
  if (reducedMotion()) return
  const width = Math.min(innerWidth, 512)
  const left = (innerWidth - width) / 2
  const height = innerHeight * 0.7
  for (let i = 0; i < 30; i++) {
    const el = particle(i % 3 ? 'leaf' : 'dot', rand(left + 12, left + width - 12), -10, colors[i % colors.length])
    const fall = height - rand(0, 80)
    const sway = rand(-30, 30)
    el.animate(
      [
        { transform: 'translate(-50%,-50%) translate(0px,0px) rotate(0deg)', opacity: 0 },
        { transform: `translate(-50%,-50%) translate(${sway * 0.3}px,${fall * 0.1}px) rotate(40deg)`, opacity: 1, offset: 0.1 },
        { transform: `translate(-50%,-50%) translate(${-sway * 0.5}px,${fall * 0.55}px) rotate(160deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(-50%,-50%) translate(${sway}px,${fall}px) rotate(280deg)`, opacity: 0 },
      ],
      { duration: rand(1900, 2700), delay: rand(0, 700), easing: 'ease-in-out', fill: 'both' },
    ).onfinish = () => el.remove()
  }
}

/** Alle kräftigen Kategorie-Töne plus Salbeigrün und Karamell – für Tag und Woche. */
export function allTones() {
  const names = ['obst', 'kuehl', 'fleisch', 'gewuerze', 'getraenke', 'snacks', 'tk', 'drogerie', 'brot', 'haushalt']
  return [...names.map((n) => cssVar(`--color-cat-${n}-deep`)), cssVar('--color-brand'), cssVar('--color-caramel')].filter(Boolean)
}
