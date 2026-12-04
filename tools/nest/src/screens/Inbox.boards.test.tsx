import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { askDesignOf, isAskBoards } from '../data/inbox'
import type { InboxItem } from '../data/types'
import { DataContext } from '../data/useData'
import { Inbox } from './Inbox'

// item_350: a crow ask with several images shows them on the design stage, one at a time.
const theme = vi.hoisted(() => ({ v: 'gundam' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.v }))

const ID = 'ask/20261204-home-hero'
const snapshot = async (): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(fixtureSource(), (x) => { box.s = x })()
  return box.s!
}
const at = (w: number, search = '') => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search, pathname: '/inbox' })
}
const render = (el: React.ReactElement) => renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}>{el}</DataContext.Provider>)
const reader = (html: string) => html.slice(html.indexOf('id="rt"'))
afterEach(() => { vi.unstubAllGlobals(); theme.v = 'gundam' })

describe('askDesignOf (item_350)', () => {
  const row = async () => (await fixtureSource().inbox()).find((r) => r.id === ID)!
  it('maps the ask choices to board letters, the recommended one first in view', async () => {
    const r = await row()
    const q = (await fixtureSource().askQuestion!('20261204-home-hero'))!
    expect(isAskBoards(r)).toBe(true)
    const d = askDesignOf(r, q.choices!, q.recommended)
    expect(d.letters).toEqual(['A', 'B', 'C', 'D'])
    expect(d.recommend).toBe('B')
    expect([d.label('B'), d.note('B'), d.choice?.('B')]).toEqual(['Top bar', 'Full-width bar, hatched.', '2'])
    expect(d.file('D', '')).toMatch(/04-hero-D\.png$/)
  })
  it('needs more than one image', async () => {
    const r = await row()
    expect(isAskBoards({ ...r, artifacts: r.artifacts.slice(0, 1) } as InboxItem)).toBe(false)
    expect(isAskBoards({ ...r, source: 'plan' } as InboxItem)).toBe(false)
  })
})

describe.each(['gundam', 'catppuccin'])('ask boards on the stage (%s)', (t) => {
  it.each([[1440, 'laptop'], [368, 'phone']])('renders the shot and four thumbs at %ipx (%s)', async (w) => {
    theme.v = t
    at(w, `?item=${encodeURIComponent(ID)}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toMatch(/class="g?stage/)
    expect((r.match(/class="thumb( on)?"/g) ?? []).length).toBe(4)
    // Images of an ask come from the doc route, never from a mission artifact.
    expect(r).toContain('data:image/svg+xml')
    expect(r).toContain('width%3D%222000%22')
  })
})
