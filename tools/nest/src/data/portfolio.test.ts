import { describe, expect, it } from 'vitest'
import { ganttOf, groups, hero, mileName, portfolioOf, spark, sparkPoints, startRows, strip, subline, type Card } from './portfolio'

const NOW = new Date('2026-11-09T16:10:00+01:00')
const card = (o: Partial<Card> & { name: string }): Card => ({ health: { value: 'no date', reason: 'no target date' }, ...o })

describe('portfolioOf (item_329)', () => {
  it('reads cards and maps an unknown health to no date', () => {
    const cs = portfolioOf({ data: { projects: [{ name: 'a', health: { value: 'weird' } }, { nope: 1 }] }, stale: false, updated_at: '' })
    expect(cs.map((c) => [c.name, c.health.value])).toEqual([['a', 'no date']])
    expect(portfolioOf({ data: null, stale: true, updated_at: '' })).toEqual([])
  })
})

describe('groups and strip', () => {
  it('orders worst first and counts the scoped cards', () => {
    const cs = [card({ name: 'i', health: { value: 'idle' } }), card({ name: 'l', health: { value: 'late' } }), card({ name: 'o' }), card({ name: 'o2' })]
    expect(groups(cs).map((g) => [g.health, g.cards.length])).toEqual([['late', 1], ['no date', 2], ['idle', 1]])
    expect(strip(cs)).toBe('1 late, 2 open, 1 idle')
  })
})

describe('subline', () => {
  it('prefers milestone progress, then target, then flight counts', () => {
    expect(mileName('1 - Projects and roadmap (Now)')).toBe('Projects and roadmap')
    expect(subline(card({ name: 'a', milestone: { name: '1 - Road (Now)', done: 5, of: 11 } }))).toBe('Road, 5 of 11')
    expect(subline(card({ name: 'a', milestone: { name: 'x', done: 0, of: 0, target: '2026-12-01' } }))).toBe('target 1 Dec')
    expect(subline(card({ name: 'a', in_flight: [{}], ready: [{ ref: 'item_1', title: 't' }] }))).toBe('1 in flight, 1 ready')
    expect(subline(card({ name: 'a' }))).toBe('no backlog')
  })
})

describe('spark', () => {
  it('counts the last days, oldest first, and draws within the box', () => {
    const v = spark({ '2026-11-09': 4, '2026-11-08': 2, '2026-10-01': 9 }, NOW, 5)
    expect(v).toEqual([0, 0, 0, 2, 4])
    const pts = sparkPoints(v, 80, 20).split(' ').map((p) => p.split(',').map(Number))
    expect(pts).toHaveLength(5)
    expect(pts.every(([x, y]) => x >= 0 && x <= 80 && y >= 0 && y <= 20)).toBe(true)
  })
})

describe('hero', () => {
  it('shows progress with time used, or a passed target', () => {
    const h = hero(card({ name: 'crow', road: { done: 0, total: 3, start: '2026-11-01', target: '2026-11-17', miles: [] }, milestone: { name: 'm', done: 5, of: 11 } }), NOW)
    expect([h.name, h.em, h.tail]).toEqual(['m', '45% done', 'with 50% of the time used'])
    expect(h.why).toBe('Target Nov 2026. No target date.')
    const l = hero(card({ name: 'lambda', health: { value: 'late', reason: 'target passed', pinned_until: '2026-11-12' }, release: { date: '2026-11-01' } }), NOW)
    expect(l.em).toBe('target passed 1 Nov')
    expect(l.why).toBe('Target Nov 2026. Target passed, pinned until 12 Nov.')
  })
})

describe('ganttOf', () => {
  it('draws the current mile to now and dashes to the target; undated next miles get a label', () => {
    const g = ganttOf(card({
      name: 'crow',
      road: { done: 1, total: 3, current: '2 - B (Now)', start: '2026-10-01', target: '', miles: [
        { title: '1 - A', done: true }, { title: '2 - B (Now)', done: false }, { title: '3 - C (Next)', done: false },
      ] },
      milestone: { name: '2 - B (Now)', done: 3, of: 6, target: '2027-01-15' },
    }), NOW)
    expect(g.rows.map((r) => [r.title, r.state, r.label])).toEqual([['A', 'done', 'done'], ['B', 'current', '3 of 6'], ['C', 'next', 'next']])
    const cur = g.rows[1]
    expect(cur.x0).toBeLessThan(cur.x1!)
    expect(cur.x1).toBeCloseTo(g.now)
    expect(cur.x2).toBeCloseTo(g.target!)
    expect(g.targetLabel).toBe('15 Jan')
    expect(g.ticks.length).toBeGreaterThan(3)
  })

  it('bars dated done miles and keeps every mile date on the axis', () => {
    const g = ganttOf(card({
      name: 'x',
      road: { done: 1, total: 2, start: '2026-09-01', miles: [{ title: '1 - A', done: true, date: '2026-10-10' }, { title: '2 - B', done: false, date: '2027-06-01' }] },
    }), NOW)
    expect(g.rows[0].x0).toBeLessThan(g.rows[0].x2!)
    expect(g.rows[1].x2).toBeLessThan(1)
  })

  it('falls back to the single milestone without a road', () => {
    const g = ganttOf(card({ name: 'x', milestone: { name: 'Launch', done: 0, of: 0 } }), NOW)
    expect(g.rows).toHaveLength(1)
    expect(g.rows[0].x2).toBe(1)
    expect(g.target).toBeUndefined()
  })
})

describe('startRows', () => {
  it('drops running items, tags the first NEXT and names the request', () => {
    const c = card({
      name: 'crow',
      lanes: { now: [{ ref: 'req_075', title: 'Projects page', items: 3 }] },
      ready: [{ ref: 'item_324_x', title: 'X', request: 'req_075' }, { ref: 'item_330_y', title: 'Y', request: 'req_075' }, { ref: 'item_9_z', title: 'Z', request: 'req_001' }],
    })
    const rows = startRows(c, [{ label: 'Build item_324 (X)' } as never])
    expect(rows.map((r) => [r.short, r.tag, r.sub])).toEqual([['item_330', 'NEXT', 'Projects page'], ['item_9', 'READY', 'req_001']])
  })
})
