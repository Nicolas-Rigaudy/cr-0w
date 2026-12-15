import { describe, expect, it } from 'vitest'
import { accountLabel, accountLanes, accountTag, heldMissions } from './accountLanes'
import type { Snapshot } from './feed'
import type { Mission } from './types'
import type { OpsLane } from './ops'

const mission = (id: string, extra: Partial<Mission>): Mission => ({
  id, project: 'cr-0w', kind: 'build', goal: `goal ${id}`, state: 'queued', runs: [], version: 0,
  created: '2026-11-09T10:00:00+01:00', updated: '2026-11-09T15:00:00+01:00', ...extra,
} as unknown as Mission)

const snap = (missions: Mission[]): Snapshot => ({
  missions,
  sections: {
    accounts: { data: { accounts: [{ name: 'a', policy: 'use' }, { name: 'b', policy: 'ask-first' }, { name: 'c', policy: 'never' }] } },
    usage: { data: { limits: [
      { account: 'a', remaining_5h_pct: 0, remaining_week_pct: 58, reset_5h_at: '2026-11-09T18:30:00+01:00' },
      { account: 'b', remaining_5h_pct: 88, remaining_week_pct: 70 },
    ] } },
  },
} as unknown as Snapshot)

describe('account lanes', () => {
  it('tags each account by policy and what is left', () => {
    expect(accountTag('never')).toEqual({ tag: 'OFF', tone: 'x' })
    expect(accountTag('use', { account: 'a', remaining_5h_pct: 0, remaining_week_pct: 50 })).toEqual({ tag: 'OUT', tone: 'f' })
    expect(accountTag('use', { account: 'a', remaining_5h_pct: 74, remaining_week_pct: 1 })).toEqual({ tag: 'LOW', tone: 'n' })
    expect(accountTag('ask-first', { account: 'a', remaining_5h_pct: 88, remaining_week_pct: 70 })).toEqual({ tag: 'ASK', tone: 't' })
    expect(accountTag('use', { account: 'a', remaining_5h_pct: 88, remaining_week_pct: 70 })).toEqual({ tag: 'OK', tone: 'd' })
  })

  it('lists only queued held missions, on the account of their last usage-limit run', () => {
    const ms = [
      mission('m1', { held: 'usage limit', runs: [{ account: 'a', cause: 'usage_limit' }] as Mission['runs'] }),
      mission('m2', { held: 'no account free' }),
      mission('m3', { state: 'running', held: 'x' } as Partial<Mission>),
      mission('m4', {}),
    ]
    expect(heldMissions(ms).map((h) => [h.id, h.account, h.reason])).toEqual([['m1', 'a', 'usage limit'], ['m2', '', 'no account free']])
  })

  it('gives every account a lane with its reset, lanes and held missions', () => {
    const ms = [mission('m1', { held: 'usage limit', runs: [{ account: 'a', cause: 'usage_limit' }] as Mission['runs'] }), mission('m2', { held: 'no account free' })]
    const lanes = [{ id: 'l1', account: 'a' }, { id: 'l2', account: 'b' }] as unknown as OpsLane[]
    const { accounts, unplaced } = accountLanes(snap(ms), lanes)
    expect(accounts.map((a) => [a.name, a.tag, a.reset ?? '', a.lanes.map((l) => l.id), a.held.map((h) => h.id)])).toEqual([
      ['a', 'OUT', '2026-11-09T18:30:00+01:00', ['l1'], ['m1']],
      ['b', 'ASK', '', ['l2'], []],
      ['c', 'OFF', '', [], []],
    ])
    expect(unplaced.map((h) => h.id)).toEqual(['m2'])
    expect(accountLabel(accounts[0])).toBe('a 5h 0% · wk 58%')
    expect(accountLabel(accounts[2])).toBe('c')
  })
})
