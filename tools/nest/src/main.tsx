// Tokens first: built-in themes, then brick themes, so a brick theme wins over :root (item_267).
import './themes/modern.css'
import './themes/cyber.css'
import './themes/gundam.css'
import 'virtual:nest-themes'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startBoot } from './boot/boot'
import { apiSource } from './data/api'
import { DEMO_BRICKS, fixtureSource } from './data/fixtures'
import { DataContext } from './data/useData'
import { Router } from './router'
import './theme.css'

// The adapter is picked here and nowhere else (AC3). Builds read the core API;
// dev and tests use fixtures unless VITE_NEST_SOURCE=api.
const live = import.meta.env.PROD || import.meta.env.VITE_NEST_SOURCE === 'api'
// ?bricks shows the fixtures with demo bricks: mail, forge and team off, a user list section.
const demo = !live && new URLSearchParams(location.search).has('bricks')
const source = live ? apiSource() : demo ? fixtureSource(undefined, undefined, undefined, undefined, undefined, DEMO_BRICKS) : fixtureSource()

// Trace boot on the first Home load of a session; ?boot=1 replays it.
startBoot()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DataContext.Provider value={source}>
      <Router>
        <App />
      </Router>
    </DataContext.Provider>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
}
