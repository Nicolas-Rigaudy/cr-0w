import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { Shell } from './Shell'

const snapshot = async (): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(fixtureSource(), (x) => { box.s = x })()
  return box.s!
}

afterEach(() => { vi.unstubAllGlobals() })

describe('laptop header gauges', () => {
  it('show 5h left, week in the title and red when low, for allowed accounts only, from the usage section', async () => {
    vi.stubGlobal('location', { search: '', pathname: '/' })
    vi.stubGlobal('document', { documentElement: { dataset: {} } })
    const html = renderToStaticMarkup(<Shell active="home" snap={await snapshot()} scope="all" setScope={() => {}}>x</Shell>)
    const accts = /<span class="accts"[^>]*>(.*?)<\/span><span class="chips/.exec(html)?.[1] ?? ''
    expect([...accts.matchAll(/class="acct" title="([^"]+)"/g)].map((m) => m[1])).toEqual([
      'main: 99% of 5 hours, 43% of the week left',
      'work: 98% of 5 hours, 5% of the week left',
    ])
    expect(accts).toContain('<i class="" style="width:99%;--p:99"></i>')
    expect(accts).toContain('<span class="pc num" aria-label="99% of 5 hours, 43% of the week left">99%</span>')
    expect(accts).toContain('<span class="pc num c-f" aria-label="98% of 5 hours, 5% of the week left">98%</span>')
    expect([...accts.matchAll(/<a href="([^"]+)" class="acct"/g)].map((m) => m[1])).toEqual(['/usage/main', '/usage/work'])
    expect(accts).not.toContain('locked')
    expect(accts).not.toContain('–')
  })
})

describe('new build chip (item_283)', () => {
  it('shows a reload chip only when core serves a new Nest build', async () => {
    vi.stubGlobal('location', { search: '', pathname: '/' })
    vi.stubGlobal('document', { documentElement: { dataset: {} } })
    const snap = await snapshot()
    const render = (s: Snapshot) => renderToStaticMarkup(<Shell active="home" snap={s} scope="all" setScope={() => {}}>x</Shell>)
    expect(render(snap)).not.toContain('build-chip')
    expect(render({ ...snap, newBuild: true })).toContain('<button type="button" class="chip build-chip">new build ready · reload</button>')
  })
})

describe('tab badges (item_292)', () => {
  it('Desk carries the failed badge, Ops none, Inbox its To answer count', async () => {
    vi.stubGlobal('location', { search: '', pathname: '/' })
    vi.stubGlobal('document', { documentElement: { dataset: {} } })
    const html = renderToStaticMarkup(<Shell active="home" snap={await snapshot()} scope="all" setScope={() => {}}>x</Shell>)
    const pill = (label: string) => {
      const m = new RegExp(`<a href="/${label.toLowerCase()}"[^>]*class="pill"[^>]*>${label}(.*?)</a>`).exec(html)
      expect(m, label).not.toBeNull()
      return m![1]
    }
    expect(pill('Desk')).toContain('class="badge-t num f" data-n="2"')
    expect(pill('Ops')).not.toContain('badge')
    expect(pill('Inbox')).toContain('data-n="16"')
  })
})
