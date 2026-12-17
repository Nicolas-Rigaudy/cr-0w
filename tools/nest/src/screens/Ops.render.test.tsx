import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Ops } from './Ops'

// Ops must never render empty (item_464): every theme, laptop and phone, with the fixture state.
const theme = vi.hoisted(() => ({ t: 'cyber' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.t }))

const snapshot = async (): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(fixtureSource(), (x) => { box.s = x })()
  return box.s!
}
const at = (w: number) => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search: '', pathname: '/ops' })
}
afterEach(() => { vi.unstubAllGlobals() })

describe('Ops is never blank (item_464)', () => {
  for (const t of ['cyber', 'modern', 'gundam'])
    for (const w of [1440, 390])
      it(`${t} at ${w}px shows the page`, async () => {
        theme.t = t
        at(w)
        const html = renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}><Ops snap={await snapshot()} refresh={async () => {}} /></DataContext.Provider>)
        const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        expect(text.length).toBeGreaterThan(200)
      })
})
