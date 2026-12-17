import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { markAnswered, resetAnswered } from '../data/answered'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Desk } from './Desk'
import { Inbox } from './Inbox'

// item_358: the Inbox answers a waiting session's prompt in place, with the Desk component.
const theme = vi.hoisted(() => ({ v: 'catppuccin' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.v }))

const snapshot = async (src = fixtureSource()): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(src, (x) => { box.s = x })()
  return box.s!
}
const at = (w: number, search = '', pathname = '/inbox') => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search, pathname })
}
const render = (el: React.ReactElement) => renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}>{el}</DataContext.Provider>)
const refresh = async () => {}
// The reading pane or phone sheet: the part after the row list.
const reader = (html: string) => html.slice(html.indexOf('id="rt"'))

beforeEach(() => resetAnswered())
afterEach(() => { vi.unstubAllGlobals(); theme.v = 'catppuccin' })

describe.each(['catppuccin', 'gundam'])('Inbox answers session prompts in place (%s)', (t) => {
  it.each([[1440, 'laptop'], [368, 'phone']])('renders the question dock at %ipx (%s), Open stays secondary', async (w) => {
    theme.v = t
    at(w, '?item=w:session:6161')
    const r = reader(render(<Inbox snap={await snapshot()} refresh={refresh} />))
    expect(r).toContain('class="dk pa"')
    expect(r).toContain('ask-q')
    expect(r).toContain('Which footer layout?')
    expect(r).toMatch(/<a href="[^"]*" class="btn">Open<\/a>/)
    expect(r).toContain('answer goes to the waiting session')
  })

  it.each([1440, 368])('offers Allow once and Deny on a permission at %ipx', async (w) => {
    theme.v = t
    at(w, '?item=w:session:5151')
    const r = reader(render(<Inbox snap={await snapshot()} refresh={refresh} />))
    expect(r).toContain('aria-label="Permission asked by nest: home screen"')
    expect(r).toContain('>Allow once</button>')
    expect(r).toContain('>Deny</button>')
  })
})

describe('answered prompt rows (item_358)', () => {
  it('offers Allow on a work approval, behind a second step on the exact text (item_462)', async () => {
    at(1440, '?item=w:session:5252')
    const r = reader(render(<Inbox snap={await snapshot()} refresh={refresh} />))
    expect(r).not.toContain('Open in approvals')
    expect(r).toContain('>Allow once</button>')
    expect(r).toContain('>Deny</button>')
    expect(r).toContain('Allow asks again on this exact text')
    expect(r).toContain('git push -u origin fix-timeout')
  })

  it('drops the row as soon as the answer is accepted, before core clears the prompt', async () => {
    at(1440)
    const s = await snapshot()
    expect(render(<Inbox snap={s} refresh={refresh} />)).toContain('footer links')
    markAnswered(6161, 'p-ask')
    expect(render(<Inbox snap={s} refresh={refresh} />)).not.toContain('footer links')
  })

  it('reaches the session through the same calls as Desk', async () => {
    const src = fixtureSource()
    expect((await src.actions.answer(5151, 'p-shots', 'allow')).ok).toBe(true)
    expect((await src.actions.ask(6161, 'p-ask', [[0], [0]])).ok).toBe(true)
    const agents = ((await snapshot(src)).sections.dispatch?.data as { agents: Array<{ pid: number; prompt?: unknown }> }).agents
    expect(agents.filter((a) => a.pid === 5151 || a.pid === 6161).map((a) => a.prompt)).toEqual([null, null])
    // The session works again: its row leaves on the next refresh, even with no answered mark.
    at(1440)
    const html = render(<Inbox snap={await snapshot(src)} refresh={refresh} />)
    expect(html).not.toContain('footer links')
    expect(html).not.toContain('home screen')
    expect(html).toContain('fix timeout')
  })

  it('Desk renders the same shared component', async () => {
    at(1440, '?pid=6161&tab=overview', '/desk')
    const html = render(<Desk snap={await snapshot()} refresh={refresh} />)
    expect(html).toContain('class="dk pa"')
    expect(html).toContain('Which footer layout?')
  })
})
