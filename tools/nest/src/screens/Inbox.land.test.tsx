import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import type { WorkItem } from '../data/work'
import { Inbox, runActsOf } from './Inbox'

// item_499: the Inbox lands a finished run in place, with the Desk actions.
const theme = vi.hoisted(() => ({ v: 'catppuccin' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.v }))
afterEach(() => { vi.unstubAllGlobals(); theme.v = 'catppuccin' })

const snapshot = async (): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(fixtureSource(), (x) => { box.s = x })()
  return box.s!
}
const workOf = (s: Snapshot) => s.sections.work!.data as WorkItem[]
const at = (w: number, search: string) => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search, pathname: '/inbox' })
}
const reader = (s: Snapshot) => {
  const html = renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}><Inbox snap={s} refresh={async () => {}} /></DataContext.Provider>)
  return html.slice(html.indexOf('id="rt"'))
}

describe.each(['catppuccin', 'gundam'])('Inbox lands a finished run (%s)', (t) => {
  it.each([1440, 700, 368])('shows Land on main and Keep on branch at %ipx', async (w) => {
    theme.v = t
    const s = await snapshot()
    const run = workOf(s).find((x) => x.state === 'needs' && x.land && !x.land.state)!
    at(w, `?item=w:${run.id}`)
    const r = reader(s)
    expect(r).toContain('>Land on main</button>')
    expect(r).toContain('>Keep on branch</button>')
    expect(r).toContain(`Lands ${run.land!.branch} on ${run.land!.main}`)
  })
  it('offers Open MR on a pushed work run', async () => {
    theme.v = t
    const s = await snapshot()
    const run = workOf(s).find((x) => x.state === 'needs' && x.open_mr)!
    at(1440, `?item=w:${run.id}`)
    expect(reader(s)).toContain('>Open MR</button>')
  })
})

describe('runActsOf', () => {
  const on = { busy: false, land: vi.fn(), keep: vi.fn(), session: vi.fn() }
  const run = async () => workOf(await snapshot()).find((x) => x.land)!
  it('sends each button to its action', async () => {
    const w = await run()
    const acts = runActsOf({ ...w, land: { ...w.land!, state: 'stopped', step: 'check', reason: 'red' } }, on)
    expect(acts.map((a) => a.label)).toEqual(['Retry landing', 'Fix in a session', 'Keep on branch', 'Open'])
    acts.forEach((a) => a.run?.())
    expect(on.land).toHaveBeenCalledOnce()
    expect(on.keep).toHaveBeenCalledOnce()
    expect(on.session).toHaveBeenCalledWith(expect.stringContaining('stopped at check: red'))
  })
  it('offers no Land while the tap waits, nor when the branch is not known (item_550)', async () => {
    const w = await run()
    const labels = (state: 'queued' | 'unclear') => runActsOf({ ...w, land: { ...w.land!, state, reason: 'behind the inbox fix' } }, on).map((a) => a.label)
    expect(labels('queued')).toEqual(['Keep on branch', 'Open'])
    expect(labels('unclear')).toEqual(['Dismiss', 'Open'])
  })
  it('takes no second tap while it lands or while a call runs', async () => {
    const w = await run()
    const off = (x: WorkItem, busy: boolean) => runActsOf(x, { ...on, busy }).filter((a) => a.run).every((a) => a.off)
    expect(off({ ...w, land: { ...w.land!, state: 'landing' } }, false)).toBe(true)
    expect(off({ ...w, land: { ...w.land!, state: undefined } }, true)).toBe(true)
    expect(off({ ...w, land: { ...w.land!, state: undefined } }, false)).toBe(false)
  })
})
