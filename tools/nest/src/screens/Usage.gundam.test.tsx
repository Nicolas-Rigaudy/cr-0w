import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import type { UsageData } from '../data/usage'
import { usageFixture } from '../data/usageFixture'
import { Router } from '../router'
import { UsageView } from './Usage'

vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => 'gundam' }))

const page = (w: number, search = '', edit = (d: UsageData) => d) => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search, pathname: '/usage/acct1' })
  const src = fixtureSource()
  const now = src.now()
  return renderToStaticMarkup(<DataContext.Provider value={src}><Router><UsageView data={edit(usageFixture(now))} account="acct1" now={now} /></Router></DataContext.Provider>)
}
afterEach(() => { vi.unstubAllGlobals() })

describe('Usage, gundam laptop (item_304)', () => {
  it('lays out the head and the four plates with their part codes', () => {
    const h = page(1440)
    expect(h).toContain('og ug ug-lp')
    for (const pc of ['U-00', 'U-01', 'U-02', 'U-03', 'U-04']) expect(h).toContain(`<span class="pc">${pc}</span>`)
    expect(h).toMatch(/class="on" aria-current="page"[^>]*>acct1</)
    expect(h).toContain('2 accounts')
  })

  it('shows each account with tick meters and the forecast', () => {
    const h = page(1440)
    expect(h).toContain('38% free')
    expect(h).toContain('91% free')
    expect(h).toContain('22%/h burn')
    expect(h).toContain('data-tone="n">LOW</span>Empty at 17:53, resets 18:00')
    expect(h).toContain('Lasts past the reset')
    expect(h).toContain('aria-label="5h 38% free"')
  })

  it('tags an off-limits account and keeps its meters', () => {
    const h = page(1440, '', (d) => ({ ...d, limits: d.limits.map((l, i) => (i ? { ...l, policy: 'never', in_policy: false } : l)) }))
    expect(h.match(/data-tone="x">OFF LIMITS</g)).toHaveLength(1)
    expect(h).toContain('91% free')
  })

  it('draws the 5h window strip and both % free charts with the floor', () => {
    const h = page(1440)
    for (const k of ['5h free', 'burn', 'empty at', 'resets', 'week free', 'week resets']) expect(h).toContain(`<dt>${k}</dt>`)
    expect(h).toContain('5h, % free')
    expect(h).toContain('Week, % free')
    expect(h).toContain('empty 7 min before reset')
    expect(h).toContain('floor 10%')
    expect(h).toContain('empty 17:53')
  })

  it('opens Analysis on per day bars with the legend, By project and the day footer', () => {
    const h = page(1440)
    expect(h).toContain('aria-label="Analysis"')
    expect(h).toContain('full 5h window')
    expect(h).toContain('By project')
    expect(h).toContain('class="ug-foot"')
    expect(h).toContain('class="ret"')
  })

  it('lists sessions as a table on the session tab', () => {
    const h = page(1440, '?tab=session')
    expect(h).toContain('class="ug-tbl"')
    expect(h).toContain('Sorted by day')
  })
})

describe('Usage, gundam phone (item_304)', () => {
  it('stacks the window and the readouts, linking to Analysis', () => {
    const h = page(390)
    expect(h).toContain('og og-m ug ug-m')
    expect(h).toContain('5h, % free')
    expect(h).not.toContain('Week, % free')
    expect(h).toContain('href="/usage/acct1?view=analysis"')
  })

  it('shows Analysis as its own page with ‹ Usage', () => {
    const h = page(390, '?view=analysis')
    expect(h).toContain('‹ Usage')
    expect(h).toContain('<section class="ug-an" aria-label="Analysis">')
    expect(h).toContain('By project')
  })

  it('lists sessions as rows on the phone', () => {
    const h = page(390, '?tab=session')
    expect(h).toContain('class="ug-sl"')
  })
})
