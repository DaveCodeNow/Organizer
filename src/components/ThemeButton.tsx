import { Moon, Sun } from 'lucide-react'
import { setTheme, useTheme } from '../lib/theme'
import { IconButton } from './ui'

/** Header der Übersicht: zwischen hell und dunkel (Anthrazit/Orange) wechseln (pro Gerät gemerkt). */
export function ThemeButton() {
  const theme = useTheme()
  const dark = theme === 'dark'
  return (
    <IconButton label={dark ? 'Heller Modus' : 'Dunkler Modus'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </IconButton>
  )
}
