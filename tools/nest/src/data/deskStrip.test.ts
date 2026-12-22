import { describe, expect, it } from 'vitest'
import { contextOf, costOf, hours, laneOf, lastMove, stripOf } from './deskStrip'
import type { Agent } from './live'
import type { OpsLane } from './ops'

const now = new Date('2026-11-09T16:00:00Z')
const agent = (x: Partial<Agent> = {}): Agent =>
  ({ kind: 'session', pid: 1, account: 'main', project: 'demo', cwd: '/src/demo', session_id: 's1', state: 'waiting', started_at: '2026-11-09T14:00:00Z', ...x })
const lane = (x: Partial<OpsLane> = {}): OpsLane => ({
  id: 's1', day: '2026-11-09', project: 'demo', account: 'main', kind: 'interactive', title: 't', state: 'needs', keys: ['s1'],
  active_s: 0, wait_s: 0, cost_usd: 1.4, tokens: 0, commits: 0, runs: 1,
  spans: [
    { state: 'working', start: '2026-11-09T14:00:00Z', end: '2026-11-09T14:30:00Z' },
    { state: 'waiting', start: '2026-11-09T14:30:00Z', end: '2026-11-09T15:00:00Z', ask: true },
    { state: 'working', start: '2026-11-09T15:00:00Z', end: '2026-11-09T15:20:00Z' },
    { state: 'waiting', start: '2026-11-09T15:30:00Z', end: '2026-11-09T15:45:00Z', ask: true },
    { state: 'waiting', start: '2026-11-09T15:45:00Z', end: '2026-11-09T16:00:00Z', ask: true },
  ], ...x,
})

describe('activity strip (item_503)', () => {
  it('finds the lane by session or run id, never by an empty id', () => {
    expect(laneOf(agent(), [lane({ keys: ['x'] }), lane()])?.keys).toEqual(['s1'])
    expect(laneOf(agent({ session_id: null, run_id: 'r1' }), [lane({ keys: ['r1'] })])).toBeDefined()
    expect(laneOf(agent({ session_id: null }), [lane()])).toBeUndefined()
  })
  it('scales bars to the busiest bucket and places them in the window', () => {
    const s = stripOf(agent(), lane({ activity: [{ start: '2026-11-09T14:00:00Z', tokens: 50 }, { start: '2026-11-09T15:00:00Z', tokens: 200 }] }), now)!
    expect(s.minutes).toBe(120)
    expect(s.bars.map((b) => [b.at, b.h])).toEqual([[0, 0.25], [0.5, 1]])
  })
  it('marks each ask once; only the one still waiting is open', () => {
    const s = stripOf(agent(), lane(), now)!
    expect(s.asks).toEqual([{ at: 0.25, start: '2026-11-09T14:30:00Z', open: false }, { at: 0.75, start: '2026-11-09T15:30:00Z', open: true }])
    expect(stripOf(agent({ state: 'working' }), lane(), now)!.asks.some((x) => x.open)).toBe(false)
  })
  it('marks no ask on an idle session', () => {
    const idle = lane({ spans: lane().spans.map((x) => ({ ...x, ask: undefined })) })
    expect(stripOf(agent({ state_reason: 'idle_prompt' }), idle, now)!.asks).toEqual([])
  })
  it('falls back to equal bars from the working spans on an older core', () => {
    expect(stripOf(agent(), lane(), now)!.bars.map((b) => b.h)).toEqual([1, 1, 1, 1, 1])
  })
  it('keeps to the last eight hours and leaves out an empty lane', () => {
    const day = lane({ activity: [{ start: '2026-11-09T01:00:00Z', tokens: 9 }, { start: '2026-11-09T12:00:00Z', tokens: 3 }] })
    const s = stripOf(agent({ started_at: '2026-11-08T10:00:00Z' }), day, now)!
    expect([s.minutes, s.bars.length, s.bars[0].h]).toEqual([480, 1, 1])
    expect(stripOf(agent(), lane({ spans: [] }), now)).toBeUndefined()
  })
  it('reads context, last move, duration and cost, or nothing', () => {
    expect(contextOf(agent({ context_tokens: 57000 }))).toEqual({ pct: 38, tokens: 57000 })
    expect(contextOf(agent({ context_tokens: null }))).toBeUndefined()
    expect(lastMove(agent({ last_activity_s: 180 }), now)?.toISOString()).toBe('2026-11-09T15:57:00.000Z')
    expect(lastMove(agent(), now)).toBeUndefined()
    expect([hours(35), hours(120), hours(124)]).toEqual(['35 min', '2 h', '2 h 04'])
    expect(costOf(3, agent(), lane())).toEqual({ usd: 3, today: false })
    expect(costOf(undefined, agent({ started_at: '2026-11-07T10:00:00Z' }), lane())).toEqual({ usd: 1.4, today: true })
    expect(costOf(undefined, agent(), lane({ runs: 2 }))).toBeUndefined()
  })
})
