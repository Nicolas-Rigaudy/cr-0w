import { describe, expect, it } from 'vitest'
import { DASH, fmt } from './format'
import { cleanOps, parisDay, parisHour, type Ops } from './data/ops'

// A bad time must show a dash, never throw (item_464: "date value is not finite").
describe('date formats never throw on a bad value', () => {
  const f = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
  it('fmt shows a dash for unparseable, empty and missing input', () => {
    for (const v of ['bad', '', null, undefined, NaN, new Date('nope')]) expect(fmt(f, v as never)).toBe(DASH)
    expect(fmt(f, '2026-11-09T15:30:00Z')).not.toBe(DASH)
  })
  it('ops helpers read a bad time as unknown', () => {
    expect(Number.isNaN(parisHour('nope'))).toBe(true)
    expect(parisDay(new Date('nope'))).toBe(DASH)
  })
  it('cleanOps drops spans and queued starts that do not parse', () => {
    const d = cleanOps({
      days: ['2026-11-09', 'bad'],
      lanes: [{ id: 'a', spans: [{ state: 'work', start: 'bad', end: '2026-11-09T10:00:00Z' }, { state: 'work', start: '2026-11-09T09:00:00Z', end: '2026-11-09T10:00:00Z' }] }],
      queue: [{ id: 'q', next: 'bad', expected_start: '2026-11-09T11:00:00Z' }],
    } as unknown as Ops)
    expect(d.days).toEqual(['2026-11-09'])
    expect(d.lanes[0].spans).toHaveLength(1)
    expect(d.queue![0].next).toBeUndefined()
    expect(d.queue![0].expected_start).toBe('2026-11-09T11:00:00Z')
  })
})
