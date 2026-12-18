// Hot or cold mark of a waiting session's prompt cache (item_470): minutes until the cache
// cools, then the cost of resuming it. The numbers come from crow-runs agents[].cache.
import type { Agent, CacheView } from './live'
import { tok, usd } from './usageView'

// cacheLine reads "cache hot 23m · 114k · resume $0.91", "cache cold · 114k · resume $0.91",
// or "cache ? · 114k" when the TTL is unknown.
export function cacheLine(c: CacheView | null | undefined): string | null {
  if (!c || !c.context_tokens) return null
  const mark = c.hot == null ? '?' : c.hot ? 'hot' : 'cold'
  const left = c.hot ? ` ${Math.max(1, Math.ceil((c.cold_in_s ?? 0) / 60))}m` : ''
  const cost = c.resume_usd != null ? ` · resume ${usd(c.resume_usd)}` : ''
  return `cache ${mark}${left} · ${tok(c.context_tokens)}${cost}`
}

// askAgent finds the live session an ask came from: same cdx account and launcher pid.
export function askAgent(s: { account: string; pid: number } | undefined, agents: Agent[] | null | undefined): Agent | null {
  if (!s || !agents) return null
  return agents.find((a) => a.account === s.account && a.launcher_pid === s.pid) ?? null
}
