import { describe, expect, it } from 'vitest'
import type { Card } from './portfolio'
import { active, apply, counts, DEFAULTS, grouped, itemsOf, loadFilters, requestTitle, statusesOf, type Filters } from './projectItems'

const now = new Date('2026-12-07T12:00:00+01:00')
const card = (items: unknown[], extra: Partial<Card> = {}): Card => ({
  name: 'cr-0w', health: { value: 'no date' },
  lanes: { now: [{ ref: 'req_080', title: 'Work queue', items: 2 }], next: [{ ref: 'req_081', title: 'Usage', items: 1 }], later: [] },
  ...extra, items,
} as unknown as Card)
const raw = [
  { ref: 'item_1_a', kind: 'backlog', title: 'Alpha board', status: 'Ready', progress: '0%', request: 'req_080', lane: 'now', updated: '2026-12-06T10:00:00+01:00', rank: 1 },
  { ref: 'item_2_b', kind: 'backlog', title: 'Beta list', status: 'Ready', progress: '10%', request: 'req_081', lane: 'next', updated: '2026-11-01T10:00:00+01:00', rank: 2 },
  { ref: 'task_3_c', kind: 'task', title: 'Gamma task', status: 'In progress', progress: '60%', request: 'req_080', lane: 'now', updated: '2026-12-05T10:00:00+01:00', rank: 3 },
  { ref: 'item_4_d', kind: 'backlog', title: 'Delta draft', status: 'Draft', progress: '0%', lane: '', rank: 4 },
  { ref: 'item_5_e', kind: 'backlog', title: 'Epsilon', status: 'Blocked', progress: '5%', request: 'req_099', lane: 'later', rank: 5 },
  { ref: 'item_6_f', kind: 'backlog', title: 'Zeta', status: 'Proposed', progress: '0%', rank: 6 },
]
const f = (o: Partial<Filters> = {}): Filters => ({ ...DEFAULTS, ...o })

describe('itemsOf', () => {
  it('reads items[] and marks items a live agent of the project holds as running', () => {
    const items = itemsOf(card(raw), [
      { project: 'cr-0w', label: 'Build item_2 (X)', pid: 42 } as never,
      { project: 'lambda', label: 'Build item_1' } as never,
    ])
    expect(items).toHaveLength(6)
    expect(items.find((i) => i.ref === 'item_2_b')?.running).toBe(true)
    expect(items.find((i) => i.ref === 'item_1_a')?.running).toBe(false)
    expect(items.find((i) => i.ref === 'item_2_b')?.pid).toBe(42)
    expect(items.find((i) => i.ref === 'item_1_a')?.pid).toBeUndefined()
    expect(items[2]).toMatchObject({ kind: 'task', progress: 60, lane: 'now' })
  })
  it('falls back to ready[] on an older core', () => {
    const c = { name: 'x', health: { value: 'idle' }, ready: [{ ref: 'item_9_z', title: 'Z', progress: '20%' }] } as Card
    expect(itemsOf(c)).toEqual([expect.objectContaining({ ref: 'item_9_z', status: 'Ready', kind: 'backlog', rank: 1, progress: 20 })])
  })
})

describe('apply', () => {
  const items = itemsOf(card(raw))
  const refs = (xs: { ref: string }[]) => xs.map((x) => x.ref.split('_').slice(0, 2).join('_'))
  it('default view is every open item by rank, Ready first', () => {
    expect(refs(apply(items, f(), '', now))).toEqual(['item_1', 'item_2', 'task_3', 'item_4', 'item_5', 'item_6'])
  })
  it('focus, type, hidden statuses and search narrow the list', () => {
    expect(refs(apply(items, f({ focus: 'ready' }), '', now))).toEqual(['item_1', 'item_2'])
    expect(refs(apply(items, f({ focus: 'blocked' }), '', now))).toEqual(['item_5'])
    expect(refs(apply(items, f({ focus: 'recent' }), '', now))).toEqual(['item_1', 'task_3'])
    expect(refs(apply(items, f({ kind: 'task' }), '', now))).toEqual(['task_3'])
    expect(refs(apply(items, f({ hide: ['Ready', 'Proposed'] }), '', now))).toEqual(['task_3', 'item_4', 'item_5'])
    expect(refs(apply(items, f(), 'beta', now))).toEqual(['item_2'])
    expect(refs(apply(items, f(), 'task_3', now))).toEqual(['task_3'])
  })
  it('ready to start leaves out running items', () => {
    const run = itemsOf(card(raw), [{ project: 'cr-0w', title: 'item_1' } as never])
    expect(refs(apply(run, f({ focus: 'ready' }), '', now))).toEqual(['item_2'])
  })
  it('sorts by updated and progress', () => {
    expect(refs(apply(items, f({ sort: 'updated' }), '', now)).slice(0, 3)).toEqual(['item_1', 'task_3', 'item_2'])
    expect(refs(apply(items, f({ sort: 'progress' }), '', now)).slice(0, 2)).toEqual(['task_3', 'item_2'])
  })
})

describe('grouped', () => {
  const c = card(raw)
  const items = itemsOf(c)
  it('groups by lane by default, empty lanes left out, no lane last', () => {
    const g = grouped(apply(items, f(), '', now), 'lane', c)
    expect(g.map((x) => [x.label, x.items.length])).toEqual([['Now', 2], ['Next', 1], ['Later', 1], ['No lane', 2]])
    expect(g[0].note).toBe('Work queue')
  })
  it('groups by status with extra statuses last, or one flat group', () => {
    expect(grouped(items, 'status', c).map((x) => x.label)).toEqual(['In progress', 'Ready', 'Draft', 'Blocked', 'Proposed'])
    expect(grouped(items, 'flat', c)).toHaveLength(1)
  })
})

describe('counts and helpers', () => {
  const c = card(raw)
  const items = itemsOf(c)
  it('counts every option over the open items', () => {
    const n = counts(items, now)
    expect(n).toMatchObject({ all: 6, ready: 2, kind: { backlog: 5, task: 1 }, focus: { all: 6, ready: 2, blocked: 1, recent: 2 } })
    expect(n.status.Proposed).toBe(1)
    expect(statusesOf(items)).toEqual(['In progress', 'Ready', 'Draft', 'Blocked', 'Proposed'])
  })
  it('counts filters away from the defaults', () => {
    expect(active(DEFAULTS)).toBe(0)
    expect(active(f({ focus: 'ready', kind: 'task', hide: ['Draft'], sort: 'updated', group: 'flat' }))).toBe(3)
  })
  it('names the request from the lanes', () => {
    expect(requestTitle(c, 'req_080_work')).toBe('Work queue')
    expect(requestTitle(c, 'req_099')).toBe('req_099')
  })
  it('loads saved filters defensively', () => {
    expect(loadFilters(null)).toEqual(DEFAULTS)
    expect(loadFilters('{"focus":"nope","kind":"task","hide":["Draft",3],"group":"status"}')).toEqual(f({ kind: 'task', hide: ['Draft'], group: 'status' }))
  })
})
