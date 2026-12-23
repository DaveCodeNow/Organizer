import { useSyncExternalStore } from 'react'

/**
 * Darstellung pro Gerät: hell (Creme, Salbeigrün) oder dunkel (Anthrazit, gedecktes Orange).
 * Ohne eigene Wahl folgt die App dem System. Das Attribut setzt schon ein kleines Skript in index.html,
 * damit beim Laden nichts hell aufblitzt.
 */
export type Theme = 'light' | 'dark'

const KEY = 'theme'
const dark = () => window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

function stored(): Theme | null {
  try {
    const v = localStorage.getItem(KEY)
    // „neon“ = frühere Bezeichnung des Darkmodes
    return v === 'light' ? 'light' : v === 'dark' || v === 'neon' ? 'dark' : null
  } catch {
    return null
  }
}

export const currentTheme = (): Theme => stored() ?? (dark().matches ? 'dark' : 'light')

function apply() {
  const t = currentTheme()
  document.documentElement.dataset.theme = t
  // Statusleiste/Browserrahmen in der Hintergrundfarbe
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim())
  listeners.forEach((l) => l())
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t)
  } catch {}
  apply()
}

/** Einmal beim Start: Meta-Farbe setzen und Systemwechsel verfolgen (solange nichts gewählt ist). */
export function initTheme() {
  apply()
  dark().addEventListener('change', apply)
}

export function useTheme() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    currentTheme,
  )
}
