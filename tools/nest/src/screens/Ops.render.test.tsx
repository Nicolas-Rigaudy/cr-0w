import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import stateOps from '../../fixtures/states/ops.json'
import { cleanOps, parisDay, type Ops as OpsData } from '../data/ops'
import { Ops, seedOps } from './Ops'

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
        const snap = await snapshot()
        // A static render runs no effect: seed the loaded payload so the lanes really draw.
        const day = parisDay(snap.now)
        seedOps({ query: `day=${day}`, mode: 'day', day, data: { ...(stateOps as unknown as OpsData), days: [day], lanes: (stateOps as unknown as OpsData).lanes.map((l) => ({ ...l, day })) } })
        const html = renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}><Ops snap={snap} refresh={async () => {}} /></DataContext.Provider>)
        const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        expect(text.length).toBeGreaterThan(200)
        expect(text).toContain('ops timeline design')
      })
})

describe('Ops with a bad time in the feed (item_464)', () => {
  it('renders, with the bad span and queue time cleaned out', async () => {
    theme.t = 'gundam'
    at(1440)
    const snap = await snapshot()
    const day = parisDay(snap.now)
    const base = stateOps as unknown as OpsData
    const bad = { ...base, days: [day], lanes: base.lanes.map((l) => ({ ...l, day, spans: [...l.spans, { ...l.spans[0], start: 'bad', end: 'worse' }] })), queue: [{ ...(base.queue?.[0] ?? {}), next: 'bad', expected_start: 'nope' }] } as unknown as OpsData
    seedOps({ query: `day=${day}`, mode: 'day', day, data: cleanOps(bad) })
    const html = renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}><Ops snap={snap} refresh={async () => {}} /></DataContext.Provider>)
    expect(html).not.toContain('hit an error')
    expect(html.replace(/<[^>]+>/g, ' ').length).toBeGreaterThan(200)
  })
})
