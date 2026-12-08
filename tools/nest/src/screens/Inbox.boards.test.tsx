import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { askDesignOf, isAskBoards } from '../data/inbox'
import type { InboxItem } from '../data/types'
import { DataContext } from '../data/useData'
import { Inbox } from './Inbox'
import { BoardStage } from './InboxBoards'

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

describe.each(['gundam', 'catppuccin'])('ask boards side by side (item_381, %s)', (t) => {
  it('shows the four boards at once on laptop, each header a pick and each image a zoom', async () => {
    theme.v = t
    at(1440, `?item=${encodeURIComponent(ID)}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toContain('class="bgrid n4"')
    expect((r.match(/class="bcard/g) ?? []).length).toBe(4)
    expect((r.match(/role="radio" aria-checked="false" aria-label="Pick Option/g) ?? []).length).toBe(4)
    expect((r.match(/aria-label="Zoom Option/g) ?? []).length).toBe(4)
    expect(r).toContain('Click to zoom')
    // item_392: a comment per board, Approve and send waits for a pick, nothing else sends.
    expect((r.match(/class="bcard can"/g) ?? []).length).toBe(4)
    expect(r).toMatch(/disabled=""[^>]*>Approve and send<\/button>/)
    expect(r).toContain('aria-label="General note"')
    expect(r).not.toMatch(/>(Choose|Pick|Send|Undo)[^<]*<\/button>/)
    // Images of an ask come from the doc route, never from a mission artifact.
    expect(r).toContain('data:image/svg+xml')
    expect(r).toContain('width%3D%222000%22')
  })

  it('shows one board under letter tabs on the phone, read only', async () => {
    theme.v = t
    at(368, `?item=${encodeURIComponent(ID)}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toContain('class="bstage ph"')
    expect((r.match(/class="bcard/g) ?? []).length).toBe(1)
    expect(r).toContain('class="bseg"')
    expect(r).toContain('Tap to zoom')
    expect(r).toContain('Visual picks happen on the laptop')
    expect(r).not.toContain('aria-label="Pick Option')
  })

  it('lays two boards side by side', async () => {
    theme.v = t
    at(1440, `?item=${encodeURIComponent('ask/20261109-now-block')}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toContain('class="bgrid n2"')
    expect((r.match(/class="bcard/g) ?? []).length).toBe(2)
  })

  it('opens an answered ask from its link on the decision, with no pick controls', async () => {
    theme.v = t
    at(1440, `?item=${encodeURIComponent('ask/20261109-rail-density')}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toContain('class="bstage done"')
    expect(r).toContain('class="bdone" role="status"')
    expect(r).not.toContain('aria-label="Pick Option')
    expect(r).not.toContain('Comment on')
    expect(r).not.toContain('Approve and send')
    expect(r).toContain('Boards stay open to zoom.')
  })

})

describe('an open board ask (item_392)', () => {
  it('gives each board a comment field and marks the selected card, with no send on the stage', async () => {
    at(1440)
    const src = fixtureSource()
    const r = (await src.inbox()).find((x) => x.id === ID)!
    const q = (await src.askQuestion!('20261204-home-hero'))!
    const d = askDesignOf(r, q.choices!, q.recommended)
    const v = { picked: ['2'], notes: { '2': 'thinner bar' }, other: false, otherText: '', note: '' }
    const pick = { v, busy: false, err: '', ready: true, select() {}, noteFor() {} } as unknown as Parameters<typeof BoardStage>[0]['pick']
    const html = render(<BoardStage r={r} d={d} q={q} pick={pick} phone={false} />)
    expect((html.match(/aria-label="Comment on Option/g) ?? []).length).toBe(4)
    expect(html).toContain('value="thinner bar"')
    expect((html.match(/PICKED/g) ?? []).length).toBe(1)
    expect(html).not.toContain('Approve and send')
  })
})

describe('the answered view (item_381)', () => {
  it('shows the chosen board, when, where, the note, and dims the others', async () => {
    at(1440)
    const src = fixtureSource()
    const r = (await src.inbox()).find((x) => x.id === 'ask/20261109-rail-density')!
    const q = (await src.askQuestion!('20261109-rail-density'))!
    const d = askDesignOf(r, q.choices!, q.recommended)
    const html = render(<BoardStage r={r} d={d} q={q} phone={false} />)
    expect(html).toContain('<b class="bl">B</b><div class="bdt"><b>B, Labelled</b>')
    expect(html).toContain('Answered 13:21 from Nest · sent to the asking session')
    expect(html).toContain('“Keep the counts on the right.”')
    expect(html).toContain('CHOSEN')
    expect(html).toContain('class="bcard dim"')
    expect(html).toContain('class="bcard on"')
    expect(html).not.toContain('role="radio"')
  })
})
