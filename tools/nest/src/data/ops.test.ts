import { describe, expect, it } from 'vitest'
import { redirect } from '../router'
import { axis, busy, endText, groups, hhmm, isoWeek, opsKind, opsTag, parisHour, runId, shiftDay, spendText, stats, type OpsLane } from './ops'

const lane = (id: string, project: string, kind: OpsLane['kind'], state: string, spans: Array<[string, string, string]>, extra: Partial<OpsLane> = {}): OpsLane => ({
  id, day: '2026-11-09', project, account: 'personal', kind, title: id, state, keys: [id], active_s: 3600, wait_s: 0, cost_usd: 1, tokens: 0, commits: 0, runs: 1,
  spans: spans.map(([s, a, b]) => ({ state: s as OpsLane['spans'][0]['state'], start: `2026-11-09T${a}:00+01:00`, end: `2026-11-09T${b}:00+01:00` })), ...extra,
})

describe('ops helpers', () => {
  it('reads Paris hours and ISO weeks', () => {
    expect(parisHour('2026-11-09T15:30:00Z')).toBe(16.5)
    expect(isoWeek('2026-11-09')).toBe('2026-W46')
    expect(isoWeek('2026-01-01')).toBe('2026-W01')
    expect(isoWeek('2026-11-19')).toBe('2026-W47')
    expect(isoWeek('2027-01-03')).toBe('2026-W53')
    expect(shiftDay('2026-11-30', 1)).toBe('2026-12-01')
  })

  it('keeps a fixed 08-20 axis, widened by spans and now; full is 24h', () => {
    const ls = [lane('a', 'p', 'run', 'done', [['working', '06:20', '10:10']])]
    expect(axis(ls, false, 0)).toEqual([6, 20])
    expect(axis([], true, 21.2)).toEqual([8, 22])
    expect(axis([], false, 0)).toEqual([8, 20])
    expect(axis(ls, false, 0, 'full')).toEqual([0, 24])
    const carried = [lane('b', 'p', 'interactive', 'done', [['waiting', '00:00', '09:50']])]
    expect(axis(carried, false, 0)).toEqual([8, 20])
  })

  it('groups by project, busiest first, live lanes first', () => {
    const ls = [
      lane('x', 'small', 'run', 'done', [['working', '08:00', '08:10']], { active_s: 600 }),
      lane('old', 'big', 'run', 'done', [['working', '08:00', '09:00']]),
      lane('now', 'big', 'interactive', 'working', [['working', '12:00', '13:00']]),
    ]
    expect(groups(ls).map((g) => [g.project, g.lanes.map((l) => l.id)])).toEqual([['big', ['now', 'old']], ['small', ['x']]])
  })

  it('counts the day and merges busy spans', () => {
    const ls = [
      lane('s', 'p', 'interactive', 'working', [['working', '08:00', '09:00'], ['idle', '09:00', '10:00']]),
      lane('r', 'p', 'run', 'done', [['working', '08:30', '09:30'], ['done', '09:30', '09:40']], { keys: ['r', 'a1b2c3d4e5f60718293a4b5c6d7e8f90'] }),
      lane('f', 'p', 'mission', 'failed', [['failed', '11:00', '11:10']]),
    ]
    expect(stats(ls)).toMatchObject({ lanes: 3, sessions: 1, runs: 2, done: 1, failed: 1, cost: 3 })
    expect(busy(ls)).toEqual([[8, 9 + 40 / 60], [11, 11 + 10 / 60]])
    expect(runId(ls[1])).toBe('a1b2c3d4e5f60718293a4b5c6d7e8f90')
    expect(runId(ls[0])).toBeUndefined()
  })

  it('tags lanes for the gundam rows and writes durations as 11h00', () => {
    expect(opsTag(lane('a', 'crow', 'interactive', 'needs', []))).toEqual({ tag: 'WAIT', tone: 'n' })
    expect(opsTag(lane('a', 'crow', 'run', 'run', []))).toEqual({ tag: 'LIVE', tone: 'w' })
    expect(opsTag(lane('a', 'crow', 'run', 'stuck', []))).toEqual({ tag: 'STUCK', tone: 'n' })
    expect(opsTag(lane('a', 'crow', 'mission', 'failed', []))).toEqual({ tag: 'FAIL', tone: 'f' })
    expect(opsTag(lane('a', 'crow', 'run', 'done', []))).toEqual({ tag: 'DONE', tone: 'd' })
    expect(opsKind(lane('a', 'crow', 'interactive', 'idle', []))).toBe('ses')
    expect(opsKind(lane('a', 'crow', 'routine', 'done', []))).toBe('run')
    expect(hhmm(39600)).toBe('11h00')
    expect(hhmm(6000)).toBe('1h40')
    expect(hhmm(0)).toBe('0h00')
  })

  it('words a budget end as the Desk does and keeps FAIL for a run that broke (item_486)', () => {
    expect(opsTag(lane('a', 'crow', 'run', 'paused', [], { end: 'paused: budget' }))).toEqual({ tag: 'PAUS', tone: 'n' })
    expect(opsTag(lane('a', 'crow', 'mission', 'done', [], { end: 'over budget $5.02 of $5' }))).toEqual({ tag: 'DONE', tone: 'd' })
    expect(opsTag(lane('a', 'crow', 'run', 'failed', []))).toEqual({ tag: 'FAIL', tone: 'f' })
    expect(endText('budget', 'paused: budget')).toBe('paused: budget')
    expect(endText('budget', 'over budget $5.02 of $5')).toBe('done, over budget $5.02 of $5')
    expect(endText('failed')).toBe('failed')
  })

  it('writes the spend footer of a run report (item_486)', () => {
    const spend = { kind: 'task', budget_usd: 5, runs: 14, avg_usd: 2.31, max_usd: 5.05, cut: 2 }
    expect(spendText({ cost_usd: 5.02, spend })).toBe('Spent $5.02 of $5. Recent task runs: 14, average $2.31, highest $5.05, 2 over budget.')
    expect(spendText({ cost_usd: null, spend: { ...spend, budget_usd: null } })).toMatch(/^Recent task runs: 14/)
    expect(spendText({ cost_usd: 1 })).toBe('')
  })

  it('redirects the old Missions list to Ops, one mission to Desk (item_292)', () => {
    expect(redirect('/missions')).toBe('/ops')
    expect(redirect('/missions/20261109-x')).toBe('/desk?mission=20261109-x')
    expect(redirect('/ops')).toBeNull()
  })
})
