import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import type { InboxItem } from '../data/types'
import { actionsOf, Inbox } from './Inbox'

vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => 'gundam' }))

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
const refresh = async () => {}

afterEach(() => { vi.unstubAllGlobals() })

describe('Inbox in gundam (item_304, design-system/inbox)', () => {
  it('draws the laptop page: I-00 header, plates with part codes, text tags and plain subs', async () => {
    at(1440)
    const html = render(<Inbox snap={await snapshot()} refresh={refresh} />)
    expect(html).toContain('class="desk ibx ib-g lp"')
    expect(html).toContain('I-00')
    expect(html).toContain('I-01')
    expect(html).toContain('I-02')
    expect(html).toContain('Oldest first')
    expect(html).toContain('Reports, read only')
    expect(html).toContain('data-tag="BASH"')
    expect(html).toContain('asks to run a command')
    expect(html).toContain('asks a question')
    expect(html.replace(/<span class="sep"> · <\/span>/g, '')).not.toContain(' · ')
    expect(html).toMatch(/ of \d+/)
  })

  it('uses Ask for changes, and keeps at most two buttons in the answer row', async () => {
    at(1440)
    const s = await snapshot()
    const inbox = s.inbox.map((r) => (r.source === 'mockup' ? { ...r, created: '2026-11-01T08:00:00+01:00' } : r))
    const html = render(<Inbox snap={{ ...s, inbox }} refresh={refresh} />)
    expect(html).toContain('>Pick A<')
    expect(html).toContain('Ask for changes')
    expect(html).toContain('RECOMMENDED')
    expect(html).toContain('click to zoom')
    const row = html.slice(html.indexOf('class="btnrow"'))
    expect(row.slice(0, row.indexOf('</div>')).match(/class="btn[ "]/g)!.length).toBeLessThanOrEqual(2)
  })

  it('opens a linked item as a phone page with ‹ Inbox and letter tabs', async () => {
    at(368, '?item=20261109-fix-push-token-refresh/v1')
    const html = render(<Inbox snap={await snapshot()} refresh={refresh} />)
    expect(html).toContain('class="desk ibx ib-g ph"')
    expect(html).toContain('‹ Inbox')
    expect(html).toContain('tap to zoom')
    expect(html).not.toContain('role="dialog"')
    expect(html).not.toContain('I-01')
  })

  // Laptop bug (ask 20261202-125843-b03aa7): a crow ask row has no mission and the reader
  // drew no answer button, so nothing posted to /api/asks.
  it('gives a crow ask row its answer button and the ask route on laptop', async () => {
    const s = await snapshot()
    const ask = { ...s.inbox[0], id: 'ask/20261202-125843-b03aa7', mission: '', kind: 'ask', source: 'ask' as const,
      type: 'choice' as const, version: 0, file: 'ask.json', ask: 'Theme: which palette?', verbs: ['answer' as const], state: 'open' as const,
      artifacts: [], compare: undefined, created: '2026-11-01T08:00:00+01:00', answered: null }
    at(1440, `?item=${ask.id}`)
    const html = render(<Inbox snap={{ ...s, inbox: [...s.inbox, ask] }} refresh={refresh} />)
    expect(html).toContain('Theme: which palette?')
    const row = html.slice(html.indexOf('class="btnrow"'))
    expect(row.slice(0, row.indexOf('</div>'))).toContain('>Answer<')
    expect(html).toContain('The answer goes to the asking session')
    expect(html).not.toContain('ask.json')
  })
})

describe('gundam actions for a crow ask row (item_348)', () => {
  it('offers Pick on the chosen option and sends its number, with no mission', () => {
    const item = { id: 'ask/a1', mission: '', project: 'cr-0w', version: 0, file: '', ask: 'Does it work?', type: 'choice',
      source: 'ask', verbs: ['answer'], state: 'open', created: '2026-12-03T09:00:00Z' } as unknown as InboxItem
    const send = vi.fn()
    const choices = [{ id: '1', label: 'it works' }, { id: '2', label: 'it fails' }]
    const i = { picked: { key: item.id, kind: 'ask', at: item.created, item }, a: { item, mission: undefined, busy: false, send },
      opts: { choices }, chosen: choices[0], design: undefined, hide: vi.fn() } as unknown as Parameters<typeof actionsOf>[0]
    const { main } = actionsOf(i)
    expect(main[0].label).toBe('Pick A')
    main[0].run!()
    expect(send).toHaveBeenCalledWith('answer', '1')
  })
})
