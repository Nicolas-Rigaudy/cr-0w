import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import stateOps from '../../fixtures/states/ops.json'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import type { Ops as OpsData } from '../data/ops'
import { DataContext } from '../data/useData'
import { Ops } from './Ops'
import { GDay, NowG, blockOf, pick, wellOf } from './OpsGundam'

vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => 'gundam' }))

const ops = stateOps as unknown as OpsData
const lane = (t: string) => ops.lanes.find((l) => l.title === t)!
const now = new Date('2026-11-09T15:10:00Z')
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
const render = (el: React.ReactElement) => renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}>{el}</DataContext.Provider>)

afterEach(() => { vi.unstubAllGlobals() })

describe('Ops in gundam (item_304, design-system/ops)', () => {
  it('draws the laptop header with O-00, Day|Week and a comma label', async () => {
    at(1440)
    const html = render(<Ops snap={await snapshot()} refresh={async () => {}} />)
    expect(html).toContain('class="og og-lp"')
    expect(html).toContain('O-00')
    expect(html).toContain('O-01')
    expect(html).toContain('O-02')
    expect(html).toContain('O-03')
    expect(html).toMatch(/Today, \w{3} \d+ \w{3}/)
    expect(html.replace(/<span class="sep"> · <\/span>/g, '')).not.toContain(' · ')
  })

  it('draws the phone page with the stat strip and four tabs', async () => {
    at(390)
    const html = render(<Ops snap={await snapshot()} refresh={async () => {}} />)
    expect(html).toContain('class="og og-m"')
    expect(html).toContain('class="og-strip"')
    for (const t of ['Now', 'Queue', 'Lanes', 'Totals']) expect(html).toContain(`>${t}<`)
  })

  it('picks the lane that waits on you first, and says since when', () => {
    expect(pick(ops.lanes)!.title).toBe('morning brief and triage')
    expect(wellOf(lane('morning brief and triage'), now)).toMatch(/^Waits on you since \d\d:\d\d\.$/)
    expect(wellOf(lane('mr12-threads-ci'), now)).toMatch(/^No progress for .+, since \d\d:\d\d\.$/)
    expect(wellOf(lane('item-87-tick'), now)).toMatch(/^Failed at \d\d:\d\d\.$/)
    expect(wellOf(lane('item-88-docs'), now)).toBe('')
    expect(wellOf(lane('item-90-cards'), now)).toBe('Paused: budget.')
    expect(wellOf(lane('budget-research'), now)).toBe('Done, over budget $5.02 of $5.')
  })

  it('colours blocks: live work in the accent, finished work neutral, idle not drawn', () => {
    const run = lane('item-90-ops')
    expect(blockOf(run, run.spans[0], true)).toBe('w')
    const done = lane('item-88-docs')
    expect(blockOf(done, done.spans[0], false)).toBe('d')
    const hub = lane('morning brief and triage')
    expect(blockOf(hub, hub.spans[1], false)).toBeNull()
    expect(blockOf(hub, hub.spans[3], true)).toBe('n')
    const tick = lane('item-87-tick')
    expect(blockOf(tick, tick.spans[1], true)).toBe('f')
  })

  it('draws the day: project groups, text tags, outlined blocks, a now line and planned routines', () => {
    const html = renderToStaticMarkup(<GDay lanes={ops.lanes} queue={ops.queue} day="2026-11-09" today="2026-11-09" now={now} scale="work" sel={pick(ops.lanes)!.id} onOpen={() => {}} />)
    expect(html).toContain('<b>crow</b> 8 lanes')
    expect(html).toContain('<b>planned</b> 1')
    expect(html).toContain('>PLAN<')
    expect(html).toContain('>PAUS<')
    expect(html).toContain('>WAIT<')
    expect(html).toContain('>FAIL<')
    expect(html).toContain('og-b w')
    expect(html).toContain('og-b p')
    expect(html).toContain('class="og-nl"')
    expect(html).toContain('og-lr on')
    expect(html).toContain('07:00')
  })

  it('lists live lanes on the phone Now tab with Open on the one that waits', () => {
    const live = ops.lanes.filter((l) => ['needs', 'working', 'run', 'idle'].includes(l.state))
    const html = renderToStaticMarkup(<NowG lanes={live} queue={ops.queue} dispatch={{ slots: { busy: 1, max: 2 }, agents: [] } as never} now={now} onOpen={() => {}} />)
    expect(html).toContain('O-04')
    expect(html).toContain('Slot 2 free. Next: Export reports as CSV.')
    expect(html).not.toContain(' · ')
  })

  it('skips a held mission for the free slot on the phone Now tab', () => {
    const first = ops.queue.find((q) => q.kind === 'mission')!
    const accts = { accounts: [], unplaced: [{ id: first.id, title: first.title, reason: 'usage limit', since: '2026-11-09T09:00:00Z' }] }
    const html = renderToStaticMarkup(<NowG lanes={[]} queue={ops.queue} accts={accts as never} dispatch={{ slots: { busy: 1, max: 2 }, agents: [] } as never} now={now} onOpen={() => {}} />)
    expect(html).not.toContain(`Next: ${first.title}.`)
  })
})
