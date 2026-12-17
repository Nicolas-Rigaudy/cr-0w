import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Inbox, seedQuestions } from './Inbox'

const theme = vi.hoisted(() => ({ v: 'gundam' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.v }))
const ID = 'ask/20261204-home-hero'
// The home-hero ask with its options taken away: four screenshots and a question (item_463).
const source = () => {
  const s = fixtureSource()
  return { ...s, askQuestion: async (id: string) => { const q = await s.askQuestion!(id); return q && { ...q, choices: [], recommended: undefined } } }
}
const snapshot = async (): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(source(), (x) => { box.s = x })()
  return box.s!
}
const at = (w: number) => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search: `?item=${encodeURIComponent(ID)}`, pathname: '/inbox' })
}
afterEach(() => { vi.unstubAllGlobals() })

const reader = (html: string) => html.slice(html.indexOf('id="rt"'))
const view = async (t: string, w: number, options = false) => {
  theme.v = t
  at(w)
  const q = await fixtureSource().askQuestion!(ID.slice(4))
  seedQuestions(ID, [options ? q! : { ...q!, choices: [], recommended: undefined }])
  return reader(renderToStaticMarkup(<DataContext.Provider value={source()}><Inbox snap={await snapshot()} refresh={async () => {}} /></DataContext.Provider>))
}

describe.each(['gundam', 'modern'])('an ask with screenshots and no options (item_463, %s)', (t) => {
  it.each([1440, 390])('shows the figures and takes a written answer at %ipx', async (w) => {
    const html = await view(t, w)
    expect(html).toContain('Figures')
    expect(html).not.toMatch(/a frame to pick/i)
    expect(html).not.toContain('Approve')
    expect(html).toContain('placeholder="Your answer"')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Answer<\/button>/)
  })
})

describe('an ask with screenshots and one option per image (item_463 AC2)', () => {
  it('keeps the board pick', async () => {
    const html = await view('gundam', 1440, true)
    expect(html).toContain('class="bstage')
    // AC2: the pick keeps its per-board comment.
    expect(html).toMatch(/placeholder="Comment on [A-D] \(optional\)"/)
    expect(html).not.toContain('placeholder="Your answer"')
  })
})
