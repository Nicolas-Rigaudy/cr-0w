import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { askDesignOf, isAskBoards, isAskFigures } from '../data/inbox'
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
    expect(isAskBoards(r, q.choices!.length, true)).toBe(true)
    const d = askDesignOf(r, q.choices!, q.recommended)
    expect(d.letters).toEqual(['A', 'B', 'C', 'D'])
    expect(d.recommend).toBe('B')
    expect([d.label('B'), d.note('B'), d.choice?.('B')]).toEqual(['Top bar', 'Full-width bar, hatched.', '2'])
    expect(d.file('D', '')).toMatch(/04-hero-D\.png$/)
  })
  it('needs more than one image', async () => {
    const r = await row()
    expect(isAskBoards({ ...r, artifacts: r.artifacts.slice(0, 1) } as InboxItem, 0, false)).toBe(false)
    expect(isAskBoards({ ...r, source: 'plan' } as InboxItem, 0, false)).toBe(false)
  })
  it('reads images as figures of one plan when there are fewer options than images', async () => {
    const r = await row()
    expect(isAskBoards(r, 4, true)).toBe(true)
    expect(isAskBoards(r, 2, true)).toBe(false)
    expect(isAskFigures(r, 2, true)).toBe(true)
    expect(isAskFigures(r, 4, true)).toBe(false)
    // No option at all: screenshots to answer in words (item_463), never a board pick.
    expect(isAskFigures(r, 0, true)).toBe(true)
    expect(isAskBoards(r, 0, true)).toBe(false)
    // Still loading its question: the board stage stays.
    expect(isAskBoards(r, 0, false)).toBe(true)
    expect(isAskFigures(r, 0, false)).toBe(false)
  })
})

describe.each(['gundam', 'catppuccin'])('ask viewer (item_395, %s)', (t) => {
  it('shows one option big on the stage with a filmstrip of frames on laptop', async () => {
    theme.v = t
    at(1440, `?item=${encodeURIComponent(ID)}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toContain('class="bstage av"')
    expect((r.match(/class="av-img"/g) ?? []).length).toBe(1)
    expect(r).toContain('class="av-film n4"')
    expect((r.match(/class="av-th/g) ?? []).length).toBe(4)
    expect((r.match(/role="radio" aria-checked="false" aria-label="Pick Option/g) ?? []).length).toBe(4)
    expect(r).toContain('aria-label="Previous option"')
    expect(r).toContain('aria-label="Next option"')
    expect(r).toContain('Click to zoom')
    // Report and Questions tabs, no Compare tab, no picked pill.
    expect(r).toMatch(/role="tab"[^>]*>Report</)
    expect(r).not.toContain('Compare')
    expect(r).not.toContain('PICKED')
    // Approve waits for a pick; nothing else sends.
    expect(r).toMatch(/disabled=""[^>]*>Approve<\/button>/)
    expect(r).toContain('aria-label="General note"')
    expect(r).not.toMatch(/>(Choose|Send|Undo)[^<]*<\/button>/)
    // Images of an ask come from the doc route, never from a mission artifact.
    expect(r).toContain('data:image/svg+xml')
    expect(r).toContain('width%3D%222000%22')
  })

  it('lets the phone pick: frames, comment and Approve', async () => {
    theme.v = t
    at(368, `?item=${encodeURIComponent(ID)}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toContain('class="bstage av ph"')
    expect((r.match(/class="av-img"/g) ?? []).length).toBe(1)
    expect(r).toContain('Tap to zoom')
    expect(r).not.toContain('Visual picks happen on the laptop')
    expect(r).toContain('aria-label="Pick Option B"')
    expect(r).toContain(">Approve</button>")
  })

  it('shows two frames for a two-board ask', async () => {
    theme.v = t
    at(1440, `?item=${encodeURIComponent('ask/20261109-now-block')}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toContain('class="av-film n2"')
    expect((r.match(/class="av-th/g) ?? []).length).toBe(2)
  })

  it('opens an answered ask from its link on the decision, with no pick controls', async () => {
    theme.v = t
    at(1440, `?item=${encodeURIComponent('ask/20261109-rail-density')}`)
    const r = reader(render(<Inbox snap={await snapshot()} refresh={async () => {}} />))
    expect(r).toContain('class="bstage av done"')
    expect(r).toContain('class="bdone" role="status"')
    expect(r).not.toContain('aria-label="Pick Option')
    expect(r).not.toContain('Comment on')
    expect(r).not.toContain('Approve')
  })
})

describe('an open board ask (item_395)', () => {
  it('holds the comment on the option in view and None of these in the bar, with no send on the stage', async () => {
    at(1440)
    const src = fixtureSource()
    const r = (await src.inbox()).find((x) => x.id === ID)!
    const q = (await src.askQuestion!('20261204-home-hero'))!
    const d = askDesignOf(r, q.choices!, q.recommended)
    const v = { picked: ['2'], notes: { '2': 'thinner bar' }, other: false, otherText: '', note: '' }
    const pick = { v, busy: false, err: '', ready: true, select() {}, noteFor() {} } as unknown as Parameters<typeof BoardStage>[0]['pick']
    const html = render(<BoardStage r={r} d={d} q={{ ...q, other: true }} pick={pick} phone={false} />)
    // The recommended option opens first: B, with its comment.
    expect((html.match(/aria-label="Comment on/g) ?? []).length).toBe(1)
    expect(html).toContain('value="thinner bar"')
    expect(html).toContain('RECOMMENDED')
    expect(html).toMatch(/class="foot av-bar"><div class="av-row"><button[^>]*>None of these</)
    expect(html).toMatch(/class="av-th at on"[^>]*aria-checked="true"/)
    expect(html).not.toContain('PICKED')
    expect(html).not.toContain('Approve')
  })
})

describe('the answered view (item_381)', () => {
  it('shows the chosen option, when, where, the note, and dims the others', async () => {
    at(1440)
    const src = fixtureSource()
    const r = (await src.inbox()).find((x) => x.id === 'ask/20261109-rail-density')!
    const q = (await src.askQuestion!('20261109-rail-density'))!
    const d = askDesignOf(r, q.choices!, q.recommended)
    const html = render(<BoardStage r={r} d={d} q={q} phone={false} />)
    expect(html).toContain('<b class="bl">B</b><div class="bdt"><b>B, Labelled</b>')
    expect(html).toContain('Answered 13:21 from Nest · sent to the asking session')
    expect(html).toContain('“Keep the counts on the right.”')
    expect(html).toMatch(/class="av-th[^"]* dim"/)
    expect(html).toMatch(/class="av-th[^"]* on"/)
    expect(html).not.toContain('role="radio"')
  })
})
