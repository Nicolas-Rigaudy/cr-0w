// Account pick on every Nest action that starts work (item_313): auto, then each allowed
// account with what it holds now (a live session, ask-first, the 5h quota left).
import { usageOf } from './home'
import { accountsOf, dispatchOf } from './live'
import type { Snapshot } from './feed'

export interface PickOpt { name: string; label: string; live: boolean }

export function pickOf(snap: Snapshot | null): PickOpt[] {
  if (!snap) return []
  const limits = usageOf(snap.sections.usage)
  const live = new Set(dispatchOf(snap.sections.dispatch).agents.filter((a) => a.kind === 'session').map((a) => a.account))
  return accountsOf(snap.sections.accounts).map((a) => {
    const l = limits.find((x) => x.account === a.name)
    const parts = [a.name, live.has(a.name) ? 'live session' : 'free']
    if (a.policy === 'ask-first') parts.push('ask-first')
    if (l) parts.push(`${l.remaining_5h_pct}% left`)
    return { name: a.name, label: parts.join(' · '), live: live.has(a.name) }
  })
}
