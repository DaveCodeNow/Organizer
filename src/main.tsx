import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Bricolage Grotesque für alles; mit optischer Größe (opsz), damit große Überschriften feiner gezeichnet werden
import '@fontsource-variable/bricolage-grotesque/opsz.css'
import './index.css'
import App from './App'
import { initSync } from './lib/sync'
import { initTheme } from './lib/theme'

initTheme()
initSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
