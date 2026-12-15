// Ops account lanes (item_440, req_087 q7 B): one lane per account in local/accounts.yaml with
// 5h and week left, the reset, the policy, and the queued missions held on it.
import { usageOf, type Limit } from './home'
import type { OpsLane, OpsTone } from './ops'
import type { Snapshot } from './feed'
import type { Mission } from './types'

export interface HeldMission { id: string; title: string; project: string; reason: string; since: string }
export interface AccountLane {
  name: string
  policy: string
  limit?: Limit
  tag: string
  tone: OpsTone
  // The reset that frees the account: the 5h one when the 5h window is out, else the week one.
  reset?: string
  lanes: OpsLane[]
  held: HeldMission[]
}

const LOW = 20

const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

// Every account of the accounts section, never-policy ones included.
export function accountList(snap: Snapshot): Array<{ name: string; policy: string }> {
  const rows = obj(snap.sections.accounts?.data).accounts
  return (Array.isArray(rows) ? rows : []).flatMap((a) => {
    const r = obj(a)
    return typeof r.name === 'string' ? [{ name: r.name, policy: typeof r.policy === 'string' ? r.policy : 'use' }] : []
  })
}

// The account a held mission waits for: the account of its last run when a usage limit cut it.
export const heldOn = (m: Mission): string => {
  const r = m.runs.at(-1)
  return r && r.cause === 'usage_limit' ? r.account : ''
}

export function heldMissions(ms: Mission[]): Array<HeldMission & { account: string }> {
  return ms.filter((m) => m.state === 'queued' && m.held).map((m) => ({
    id: m.id, title: m.goal, project: m.project, reason: m.held!, since: m.updated, account: heldOn(m),
  }))
}

export function accountTag(policy: string, l?: Limit): { tag: string; tone: OpsTone } {
  if (policy === 'never') return { tag: 'OFF', tone: 'x' }
  if (l && (l.remaining_5h_pct <= 0 || l.remaining_week_pct <= 0)) return { tag: 'OUT', tone: 'f' }
  if (l && (l.remaining_5h_pct < LOW || l.remaining_week_pct < LOW)) return { tag: 'LOW', tone: 'n' }
  if (policy === 'ask-first') return { tag: 'ASK', tone: 't' }
  return { tag: 'OK', tone: 'd' }
}

export function accountLanes(snap: Snapshot, lanes: OpsLane[]): { accounts: AccountLane[]; unplaced: HeldMission[] } {
  const limits = usageOf(snap.sections.usage)
  const held = heldMissions(snap.missions)
  const accounts = accountList(snap).map((a) => {
    const limit = limits.find((x) => x.account === a.name)
    const out5 = limit && limit.remaining_5h_pct <= 0
    const reset = (out5 ? limit?.reset_5h_at : limit && limit.remaining_week_pct <= 0 ? limit.reset_week_at : limit?.reset_5h_at) ?? undefined
    return {
      ...a, ...accountTag(a.policy, limit), limit, reset,
      lanes: lanes.filter((l) => l.account === a.name),
      held: held.filter((h) => h.account === a.name),
    }
  })
  const names = new Set(accounts.map((a) => a.name))
  return { accounts, unplaced: held.filter((h) => !names.has(h.account)) }
}

// The lane label: "main 5h 0% · wk 58%", or the policy when usage has no row for it.
export const accountLabel = (a: AccountLane) =>
  a.limit ? `${a.name} 5h ${a.limit.remaining_5h_pct}% · wk ${a.limit.remaining_week_pct}%` : a.name

export const POLICY: Record<string, string> = { use: 'use', 'ask-first': 'ask first', never: 'never used' }
