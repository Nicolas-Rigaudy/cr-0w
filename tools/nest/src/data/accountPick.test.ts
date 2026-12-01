import { describe, expect, it } from 'vitest'
import { pickOf } from './accountPick'
import type { Snapshot } from './feed'

const body = (data: unknown) => ({ data, stale: false, updated_at: null })
const snap = {
  sections: {
    accounts: body({ accounts: [{ name: 'main', policy: 'use' }, { name: 'spare', policy: 'ask-first' }, { name: 'off', policy: 'never' }] }),
    usage: body({ limits: [{ account: 'main', remaining_5h_pct: 40, remaining_week_pct: 70 }, { account: 'spare', remaining_5h_pct: 90, remaining_week_pct: 90 }] }),
    dispatch: body({ agents: [{ kind: 'session', pid: 1, account: 'main', project: 'hub' }, { kind: 'run', pid: 2, account: 'spare', project: 'hub' }] }),
  },
} as unknown as Snapshot

describe('account pick (item_313)', () => {
  it('lists allowed accounts with live session, policy and quota', () => {
    expect(pickOf(snap)).toEqual([
      { name: 'main', label: 'main · live session · 40% left', live: true },
      { name: 'spare', label: 'spare · free · ask-first · 90% left', live: false },
    ])
  })
  it('is empty without a snapshot', () => expect(pickOf(null)).toEqual([]))
})
