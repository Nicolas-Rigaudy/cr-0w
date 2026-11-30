import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Router } from '../router'
import { Reports } from './Reports'

vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => 'gundam' }))

const snapshot = async (src: ReturnType<typeof fixtureSource>): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(src, (x) => { box.s = x })()
  return box.s!
}
const page = async (w: number, search = '') => {
  const src = fixtureSource()
  const snap = await snapshot(src)
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search, pathname: '/reports' })
  return renderToStaticMarkup(<DataContext.Provider value={src}><Router><Reports snap={snap} refresh={async () => {}} /></Router></DataContext.Provider>)
}

afterEach(() => { vi.unstubAllGlobals() })

describe('Reports in gundam (item_304, design-system/reports)', () => {
  it('draws the laptop header with kind filters, six tiles and the settled plate', async () => {
    const h = await page(1440)
    expect(h).toContain('class="og og-lp rp rp-lp"')
    expect(h).toContain('R-00')
    expect(h).toContain('R-02')
    expect(h).toContain('All <span class="n all">6</span>')
    expect(h).toContain('AFK <span class="n">2</span>')
    expect(h).toContain('EOD <span class="n">0</span>')
    for (const t of ['AFK', 'BRIEF', 'DAILY', 'WKLY', 'RTRO', 'EOD']) expect(h).toContain(`data-tone="x">${t}<`)
    expect(h).toContain('from afk runs')
    expect(h).toContain('last none yet')
    expect(h).toContain('Settled only. Open decisions stay in Inbox.')
    expect(h).toContain('Newest first')
    expect(h).not.toContain(' · ')
  })

  it('shows display titles, comma summaries and the WAIT footer', async () => {
    const h = await page(1440)
    expect(h).toContain('AFK night, 9 Nov')
    expect(h).toContain('Retro batch, 6 sessions')
    expect(h).toContain('5 points, 7 runs, no decision')
    expect(h).toContain('data-tone="n">WAIT')
    expect(h).toContain('1 AFK report waits for a decision')
    expect(h).toContain('Inbox ›')
  })

  it('reads the newest AFK report with stat cards, meta and the foot buttons', async () => {
    const h = await page(1440)
    expect(h).toMatch(/class="rp-row on".*?AFK night, 9 Nov/)
    expect(h).toContain('Mon 09 07:55, 2 repos')
    expect(h).toContain('<dt>points</dt><dd>5</dd>')
    expect(h).toContain('<dt>runs</dt><dd>7</dd>')
    expect(h).toContain('<dt>decisions</dt><dd>0</dd>')
    expect(h).not.toContain('<dt>fails</dt>')
    expect(h).toContain('>Open runs<')
  })

  it('tags the retro sections and counts redirects from the sessions list', async () => {
    const h = await page(1440, '?kind=retro')
    expect(h).toContain('6 sessions')
    expect(h).toContain('<dt>redirects</dt><dd>3</dd>')
    expect(h).toContain('Applied</span><span class="og-tag" data-tone="d">DONE')
    expect(h).toContain('Proposed</span><span class="og-tag" data-tone="x">PROP')
    expect(h).toContain('nest-mrs-build, 2 corrections')
    expect(h).toContain('>Open in vault<')
  })

  it('draws the phone list and opens a report as a page with the Copy bar', async () => {
    const l = await page(390)
    expect(l).toContain('class="og og-m rp"')
    expect(l).toContain('6 settled')
    expect(l).toContain('1 waits for a decision')
    expect(l).not.toContain('rp-row on')
    const d = await page(390, '?id=afk%3A2026-11-09')
    expect(d).toContain('og-page rp')
    expect(d).toContain('‹ Reports')
    expect(d).toContain('<dt>pts</dt><dd>5</dd>')
    expect(d).toContain('class="pbar"')
  })
})
