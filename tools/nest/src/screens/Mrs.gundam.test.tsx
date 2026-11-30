import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Router } from '../router'
import { Mrs } from './Mrs'

vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => 'gundam' }))

const snapshot = async (src: ReturnType<typeof fixtureSource>): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(src, (x) => { box.s = x })()
  return box.s!
}
const at = (w: number, search = '') => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search, pathname: '/mrs' })
}
const page = async (w: number, search = '') => {
  const src = fixtureSource()
  const snap = await snapshot(src)
  at(w, search)
  return renderToStaticMarkup(<DataContext.Provider value={src}><Router><Mrs snap={snap} refresh={async () => {}} /></Router></DataContext.Provider>)
}
const noDots = (h: string) => h.replace(/<span class="sep"> · <\/span>/g, '')

afterEach(() => { vi.unstubAllGlobals() })

describe('MRs in gundam (item_304, design-system/mrs)', () => {
  it('draws the laptop header, the three list plates and their part codes', async () => {
    const h = await page(1440)
    expect(h).toContain('class="og og-lp mg mg-lp"')
    for (const c of ['M-00', 'M-01', 'M-02', 'M-03']) expect(h).toContain(c)
    expect(h).toContain('To review</span><span class="n">1</span>')
    expect(h).toContain('Mine</span><span class="n">3</span>')
    expect(h).toContain('Merged today</span><span class="n">1</span>')
    expect(h).toContain('Newest first')
    expect(h).toMatch(/1 to review.*1 needs you.*2 waiting.*1 merged today/)
    expect(noDots(h)).not.toContain(' · ')
  })

  it('tags rows by state with a sub line and a branch row with Open MR', async () => {
    const h = await page(1440)
    expect(h).toContain('data-tone="t">REVW')
    expect(h).toContain('data-tone="f">FAIL')
    expect(h).toContain('data-tone="d">PASS')
    expect(h).toContain('data-tone="w">RUN')
    expect(h).toContain('data-tone="d">MRGD')
    expect(h).toContain('data-tone="x">BRCH')
    expect(h).toContain('api, CI failed, 2 open threads')
    expect(h).toContain('api, waiting on review')
    expect(h).toContain('Open MR')
    expect(h).not.toContain('!245')
  })

  it('opens the first Mine MR with facts, stages, failure and open threads', async () => {
    const h = await page(1440)
    expect(h).toMatch(/class="mg-row on"[^>]*>.*?!239/)
    expect(h).toContain('Open on forge ↗')
    expect(h).toContain('opened ')
    expect(h).toContain('Pipeline</span><span class="pc">#8812</span>')
    expect(h).toContain('data-s="failed"')
    expect(h).toContain('test</span><span class="sv">FAIL 3:12')
    expect(h).toContain('data-s="skipped"')
    expect(h).toContain('test_reset_drops_roles')
    expect(h).toContain('0 of 1')
    expect(h).toContain('2 open, 3 resolved')
    expect(h).toContain('sync.py:112')
    expect(h).toContain('Answer threads')
    expect(h).toContain('Repo session')
    expect(h).toContain('Replies post after your OK in the threads session.')
  })

  it('shows Review first on a review MR and the patterns table with hits', async () => {
    expect(await page(1440, '?mr=242')).toContain('>Review</button>')
    const p = await page(1440, '?mr=239&tab=patterns')
    expect(p).toContain('class="mg-pat"')
    expect(p).toContain('<tr class="hit">')
    expect(p).toContain('data-tone="n">HIT')
    expect(p).toContain('HIT: this MR matches the pattern.')
  })

  it('draws the phone list as one plate with section headers', async () => {
    const h = await page(390)
    expect(h).toContain('class="og og-m mg"')
    expect(h).toContain('class="og-pn mg-one"')
    expect(h).toContain('1 needs you')
    expect(h).toContain('class="mg-sh"><span>Mine</span>')
    expect(h).not.toContain('M-01')
    expect(h).not.toContain('mg-row on')
  })

  it('opens an MR on the phone as a page with ‹ MRs and the action bar', async () => {
    const h = await page(390, '?mr=239')
    expect(h).toContain('og-page mg')
    expect(h).toContain('‹ MRs')
    expect(h).toContain('Forge ↗')
    expect(h).toContain('class="pbar"')
    expect(h).toContain('class="og-tabs"')
    expect(h).not.toContain('>Pipeline<')
  })
})
