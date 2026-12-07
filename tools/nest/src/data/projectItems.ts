import type { Agent } from './live'
import type { Card } from './portfolio'
import { shortRef } from './ready'

// Projects board item list (item_369, board B): every open Logics item of one project with the
// viewer's filters (focus, type, status), title search, sort, and lane grouping by default.

export type Kind = 'backlog' | 'task'
export interface Item {
  ref: string; kind: Kind; title: string; status: string; progress: number
  request?: string; lane?: string; updated?: string; rank: number; running: boolean
  /** Pid of the live session that holds the item, for its Open link. */
  pid?: number
}

export type Focus = 'all' | 'ready' | 'blocked' | 'recent'
export type Sort = 'rank' | 'updated' | 'progress'
export type Group = 'lane' | 'status' | 'flat'
// `hide` lists statuses switched off, so a status outside the four (Proposed) shows by default.
export interface Filters { focus: Focus; kind: Kind | 'all'; hide: string[]; sort: Sort; group: Group }

export const STATUSES = ['In progress', 'Ready', 'Draft', 'Blocked']
export const FOCUS: [Focus, string][] = [['all', 'All'], ['ready', 'Ready to start'], ['blocked', 'Blocked'], ['recent', 'Recent']]
export const SORTS: [Sort, string][] = [['rank', 'Rank'], ['updated', 'Updated'], ['progress', 'Progress']]
export const GROUPS: [Group, string][] = [['lane', 'Lane'], ['status', 'Status'], ['flat', 'None']]
export const DEFAULTS: Filters = { focus: 'all', kind: 'all', hide: [], sort: 'rank', group: 'lane' }

// Status tag text and colour class, as the B board.
export const STATUS_TAG: Record<string, [string, string]> = {
  Ready: ['READY', 'c-d'], 'In progress': ['IN PROG', 'c-w'], Draft: ['DRAFT', 'c-o'], Blocked: ['BLOCKED', 'c-f'],
}
export const statusTag = (s: string): [string, string] => STATUS_TAG[s] ?? [s.toUpperCase(), 'c-o']

const RECENT = 7 * 24 * 3600 * 1000
const pct = (p: unknown) => { const n = parseInt(String(p ?? '0'), 10); return Number.isNaN(n) ? 0 : Math.max(0, Math.min(100, n)) }

type Raw = { ref?: string; kind?: string; title?: string; status?: string; progress?: string; request?: string; lane?: string; updated?: string; rank?: number }

// Live agents whose label, title or prompt names the item hold it: it shows "running", never hidden.
export function liveText(agents: Agent[]): string {
  return agents.map((a) => `${a.label ?? ''} ${a.title ?? ''} ${a.last_prompt ?? ''}`).join(' ').toLowerCase()
}

// Items from the card: `items[]` (crow-portfolio item_369), else the older `ready[]`.
export function itemsOf(c: Card, agents: Agent[] = []): Item[] {
  const raw: Raw[] = Array.isArray((c as { items?: unknown }).items)
    ? (c as { items: Raw[] }).items
    : (c.ready ?? []).map((r, n) => ({ ...r, kind: 'backlog', status: 'Ready', rank: n + 1 }))
  const mine = agents.filter((a) => !a.project || a.project === c.name || a.project === c.short)
  const live = liveText(mine)
  const holder = (short: string) => {
    const re = new RegExp(`\\b${short}\\b`, 'i')
    return mine.find((a) => re.test(`${a.label ?? ''} ${a.title ?? ''} ${a.last_prompt ?? ''}`))?.pid
  }
  return raw
    .filter((r) => r && typeof r.ref === 'string' && typeof r.title === 'string')
    .map((r, n) => ({
      ref: r.ref!, kind: r.kind === 'task' ? 'task' : 'backlog', title: r.title!, status: r.status || 'Draft',
      progress: pct(r.progress), request: r.request || undefined, lane: r.lane || undefined, updated: r.updated || undefined,
      rank: typeof r.rank === 'number' ? r.rank : 100000 + n,
      running: !!live && new RegExp(`\\b${shortRef(r.ref!)}\\b`, 'i').test(live),
      pid: live ? holder(shortRef(r.ref!)) : undefined,
    }))
}

export const isRecent = (i: Item, now: Date) => !!i.updated && now.getTime() - new Date(i.updated).getTime() < RECENT

function focusOk(i: Item, f: Focus, now: Date) {
  if (f === 'ready') return i.status === 'Ready' && !i.running
  if (f === 'blocked') return i.status === 'Blocked'
  if (f === 'recent') return isRecent(i, now)
  return true
}

// Counts shown next to each filter option, over every open item.
export function counts(items: Item[], now: Date) {
  const by = (p: (i: Item) => boolean) => items.filter(p).length
  return {
    all: items.length,
    focus: Object.fromEntries(FOCUS.map(([f]) => [f, by((i) => focusOk(i, f, now))])) as Record<Focus, number>,
    kind: { backlog: by((i) => i.kind === 'backlog'), task: by((i) => i.kind === 'task') },
    status: Object.fromEntries(statusesOf(items).map((s) => [s, by((i) => i.status === s)])) as Record<string, number>,
    ready: by((i) => i.status === 'Ready'),
  }
}

// The four viewer statuses, then any other status the project uses (Proposed...).
export function statusesOf(items: Item[]): string[] {
  const extra = [...new Set(items.map((i) => i.status))].filter((s) => !STATUSES.includes(s)).sort()
  return [...STATUSES, ...extra]
}

export function apply(items: Item[], f: Filters, q: string, now: Date): Item[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const out = items.filter((i) =>
    focusOk(i, f.focus, now)
    && (f.kind === 'all' || i.kind === f.kind)
    && !f.hide.includes(i.status)
    && words.every((w) => `${i.title} ${shortRef(i.ref)}`.toLowerCase().includes(w)))
  const t = (i: Item) => (i.updated ? new Date(i.updated).getTime() : 0)
  const cmp: Record<Sort, (a: Item, b: Item) => number> = {
    rank: (a, b) => a.rank - b.rank,
    updated: (a, b) => t(b) - t(a) || a.rank - b.rank,
    progress: (a, b) => b.progress - a.progress || a.rank - b.rank,
  }
  return out.sort(cmp[f.sort])
}

export interface ItemGroup { key: string; label: string; note: string; items: Item[] }
const LANES: [string, string][] = [['now', 'Now'], ['next', 'Next'], ['later', 'Later']]

export function grouped(items: Item[], g: Group, c: Card): ItemGroup[] {
  if (g === 'flat') return [{ key: 'all', label: '', note: '', items }]
  if (g === 'status') {
    return statusesOf(items).map((s) => ({ key: s, label: s, note: '', items: items.filter((i) => i.status === s) })).filter((x) => x.items.length)
  }
  const named = new Set(LANES.map(([k]) => k))
  return [
    ...LANES.map(([k, label]) => ({
      key: k, label, note: (c.lanes?.[k as 'now'] ?? []).map((r) => r.title).slice(0, 2).join(', '),
      items: items.filter((i) => i.lane === k),
    })),
    { key: 'none', label: 'No lane', note: 'request not on the roadmap', items: items.filter((i) => !i.lane || !named.has(i.lane)) },
  ].filter((x) => x.items.length)
}

// Filters set away from the defaults (the count on the Filters button).
export function active(f: Filters): number {
  return (f.focus !== DEFAULTS.focus ? 1 : 0) + (f.kind !== DEFAULTS.kind ? 1 : 0)
    + (f.hide.length ? 1 : 0)
}

// Title of the item's request from the card's lanes, else the request ref.
export function requestTitle(c: Card, ref?: string): string {
  if (!ref) return ''
  const r = shortRef(ref)
  for (const k of ['now', 'next', 'later'] as const) {
    const hit = c.lanes?.[k]?.find((x) => x.ref === r)
    if (hit) return hit.title
  }
  return r
}

export function ago(iso: string | undefined, now: Date): string {
  if (!iso) return ''
  const d = (now.getTime() - new Date(iso).getTime()) / (24 * 3600 * 1000)
  if (Number.isNaN(d)) return ''
  return d < 1 ? 'today' : d < 2 ? 'yesterday' : `${Math.floor(d)}d ago`
}

// Saved filters (localStorage), read defensively.
export function loadFilters(raw: string | null): Filters {
  try {
    const v = JSON.parse(raw ?? '') as Partial<Filters>
    return {
      focus: FOCUS.some(([k]) => k === v.focus) ? v.focus! : DEFAULTS.focus,
      kind: v.kind === 'backlog' || v.kind === 'task' ? v.kind : 'all',
      hide: Array.isArray(v.hide) ? v.hide.filter((s) => typeof s === 'string') : [],
      sort: SORTS.some(([k]) => k === v.sort) ? v.sort! : DEFAULTS.sort,
      group: GROUPS.some(([k]) => k === v.group) ? v.group! : DEFAULTS.group,
    }
  } catch { return DEFAULTS }
}
