import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Router } from '../router'
import { Agenda } from './Agenda'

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
  vi.stubGlobal('location', { search, pathname: '/agenda' })
}
const page = async (w: number, search = '') => {
  const src = fixtureSource()
  const snap = await snapshot(src)
  at(w, search)
  return renderToStaticMarkup(<DataContext.Provider value={src}><Router><Agenda snap={snap} refresh={async () => {}} /></Router></DataContext.Provider>)
}
const noDots = (h: string) => h.replace(/<span class="sep"> · <\/span>/g, '')
const text = (h: string) => h.replace(/<[^>]+>/g, '')

afterEach(() => { vi.unstubAllGlobals() })

describe('Agenda in gundam (item_304, design-system/agenda)', () => {
  it('draws the laptop week grid, the Next plate and the due list with part codes', async () => {
    const h = await page(1440)
    expect(h).toContain('og og-lp')
    for (const c of ['A-00', 'A-01', 'A-02', 'A-03']) expect(h).toContain(c)
    expect(h).toContain('Week 46, 09 to 15 Nov')
    expect(text(h)).toMatch(/today 3 meetings.*1 due.*week 11 meetings.*5 due/)
    expect(h).toContain('class="ag-wk"')
    expect(h).toContain('now 16:10')
    expect(noDots(h)).not.toContain(' · ')
  })

  it('tags due rows and shows the next meeting facts with prep', async () => {
    const h = await page(1440)
    expect(h).toContain('data-tone="t">MR')
    expect(h).toContain('data-tone="n">FLUP')
    expect(h).toContain('data-tone="n">1:1')
    expect(h).toContain('data-tone="x">SPRT')
    expect(text(h)).toContain('Today, MR, api')
    expect(text(h)).toContain('Tue 10, unanswered for 3d')
    expect(text(h)).toContain('in 50 min')
    expect(text(h)).toContain('45 min')
    expect(text(h)).toContain('dev-a, dev-b, product')
    expect(h).toContain('>DONE<')
    expect(h).toContain('>TODO<')
    expect(h).toContain('Prep session')
  })

  it('draws the phone strip and the day plate', async () => {
    const h = await page(390)
    expect(h).toContain('og og-m ag')
    expect(h).toContain('ag-tile')
    expect(text(h)).toContain('Mon 09, Office')
    expect(text(h)).toContain('now 16:10')
    expect(h).not.toContain('A-01')
  })

  it('opens the next meeting on the phone as a page with the action bar', async () => {
    const h = await page(390, '?meet=next')
    expect(h).toContain('og-page ag')
    expect(h).toContain('‹ Agenda')
    expect(h).toContain('data-tone="x">MEET')
    expect(h).toMatch(/class="pbar">.*Prep session/)
  })
})
