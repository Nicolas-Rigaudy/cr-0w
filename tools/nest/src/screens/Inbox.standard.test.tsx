import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Inbox, seedQuestions } from './Inbox'

// The Inbox ask standard (item_469): full title, context summary, a reason per option, one
// recommendation and "None of these", the same in every theme and width.
const theme = vi.hoisted(() => ({ v: 'gundam' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.v }))
const ID = 'ask/20261204-home-hero'
const TITLE = 'Home hero status: which board carries the fleet line the owner reads first each morning'
const SUMMARY = 'Four layouts tried on live data; the bar keeps the line readable on the phone.'
const snapshot = async (src: ReturnType<typeof fixtureSource>): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(src, (x) => { box.s = x })()
  return box.s!
}
const at = (w: number) => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search: `?item=${encodeURIComponent(ID)}`, pathname: '/inbox' })
}
afterEach(() => { vi.unstubAllGlobals() })

const view = async (t: string, w: number, images: boolean) => {
  theme.v = t
  at(w)
  const q = (await fixtureSource().askQuestion!(ID.slice(4)))!
  seedQuestions(ID, [{ ...q, title: TITLE, summary: SUMMARY }])
  const src = fixtureSource()
  const s = images ? src : { ...src, inbox: async () => (await src.inbox()).map((r) => r.id === ID ? { ...r, artifacts: [] } : r) }
  const html = renderToStaticMarkup(<DataContext.Provider value={s}><Inbox snap={await snapshot(s)} refresh={async () => {}} /></DataContext.Provider>)
  return html.slice(html.indexOf('id="rt"'))
}

describe.each(['gundam', 'modern'])('a crow ask follows the standard (%s)', (t) => {
  it.each([1440, 390])('board ask at %ipx: full title, context, reasons, recommendation', async (w) => {
    const html = await view(t, w, true)
    expect(html.slice(0, 200)).toContain(TITLE)
    expect(html).toContain('>Context<')
    expect(html).toContain(SUMMARY)
    expect(html).toContain('Home hero: which board?')
    expect(html).toContain('Full-width bar, hatched.')
    expect(html).toContain('Status in a left rail.')
    expect(html).toContain('RECOMMENDED')
  })
})

describe.each(['gundam', 'modern'])('a choice ask without images (%s)', (t) => {
  it.each([1440, 390])('offers None of these with the reasons at %ipx', async (w) => {
    const html = await view(t, w, false)
    expect(html.slice(0, 200)).toContain(TITLE)
    expect(html).toContain(SUMMARY)
    expect(html).toContain('Full-width bar, hatched.')
    expect(html).toMatch(/recommended/i)
    expect(html).toContain('None of these')
    expect(html).toContain('acards')
    expect(html).not.toContain('bstage')
  })
})
