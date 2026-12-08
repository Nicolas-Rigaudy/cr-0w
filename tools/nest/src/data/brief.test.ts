import { describe, expect, it } from 'vitest'
import { apiBrief, awayCounts, awayLine, fixtureBrief, type BriefCard, type Receipt } from './brief'
import { awayOrder, dropTitle, trackOf } from '../ui/Brief'

const r = (job: string, result: string, ended = '2026-12-08T06:00:00Z'): Receipt => ({ job, result, ended })
const card = (away: Receipt[]): BriefCard => ({ brief: null, daily: null, away, since: '', done: '', show: true })

describe('brief away line (item_365)', () => {
  it('counts runs by result', () => {
    expect(awayCounts([r('a', 'ok'), r('b', 'failed'), r('c', 'skipped'), r('d', 'missed')])).toEqual({ ok: 1, failed: 1, other: 2 })
  })

  it('says what ran while the owner was away', () => {
    expect(awayLine(card([]))).toBe('Nothing ran while you were away.')
    expect(awayLine(card([r('a', 'ok')]))).toBe('1 run while you were away.')
    expect(awayLine(card([r('a', 'ok'), r('b', 'failed'), r('c', 'skipped')]))).toBe('3 runs while you were away, 1 failed, 1 skipped.')
  })

  it('lists failures first and keeps the rest in order', () => {
    expect(awayOrder([r('a', 'ok'), r('b', 'failed'), r('c', 'ok'), r('d', 'failed')]).map((x) => x.job)).toEqual(['b', 'd', 'a', 'c'])
  })

  it('places runs on one lane per job over the away window', () => {
    const since = '2026-12-08T00:00:00Z', now = new Date('2026-12-08T10:00:00Z')
    const away = [r('a', 'ok', '2026-12-08T05:00:00Z'), { ...r('b', 'failed', '2026-12-08T03:00:00Z'), started: '2026-12-08T02:00:00Z' }, r('a', 'ok', '2026-12-08T09:00:00Z')]
    const { lanes, ticks } = trackOf(away, since, now)
    expect(lanes.map((l) => l.job)).toEqual(['a', 'b'])
    expect(lanes[0].runs.map((x) => x.left)).toEqual([50, 90])
    expect(lanes[1].runs[0]).toMatchObject({ left: 20, width: 10 })
    expect(ticks.length).toBeGreaterThan(0)
    expect(ticks.every((t) => t.left < 88)).toBe(true)
  })

  it('drops the title line the sheet already shows', () => {
    expect(dropTitle('# Brief: Tuesday\n\n## Needs you\n- x\n')).toBe('## Needs you\n- x\n')
    expect(dropTitle('## Needs you\n')).toBe('## Needs you\n')
  })
})

describe('brief api (item_365)', () => {
  it('sends done, save and approve with the CSRF header', async () => {
    const calls: [string, RequestInit | undefined][] = []
    const api = apiBrief('/api', async (i, init) => {
      calls.push([i, init])
      return new Response('{"ok":true}', { status: 200 })
    })
    await api.done('2026-12-08T07:30:00+01:00')
    await api.save('daily', 'Hier')
    expect((await api.approve('daily')).ok).toBe(true)
    expect(calls.map(([p, i]) => `${i?.method} ${p}`)).toEqual([
      'POST /api/brief/done', 'PUT /api/rituals/daily', 'POST /api/rituals/daily/approve'])
    for (const [, i] of calls) expect((i?.headers as Record<string, string>)['X-Crow']).toBe('1')
    expect(JSON.parse(String(calls[1][1]?.body))).toEqual({ text: 'Hier' })
  })

  it('throws the server error', async () => {
    const api = apiBrief('/api', async () => new Response('{"error":"daily is approved, not a draft"}', { status: 409 }))
    await expect(api.approve('daily')).rejects.toThrow('daily is approved, not a draft')
  })

  it('fixture: done hides the card and clears the away list; approve ends the draft', async () => {
    const api = fixtureBrief(new Date('2026-12-08T09:00:00Z'))
    const c = await api.get()
    expect(c.show).toBe(true)
    expect(c.away.length).toBeGreaterThan(0)
    await api.approve('daily')
    await expect(api.save('daily', 'x')).rejects.toThrow('not a draft')
    await api.done(c.brief!.at)
    const after = await api.get()
    expect(after.show).toBe(false)
    expect(after.away).toEqual([])
    expect(after.done).toBe(c.brief!.at)
  })
})
