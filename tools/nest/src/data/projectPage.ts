import { projectHref } from '../router'
import type { AnswerRow } from './inbox'
import type { Agent } from './live'
import { HEALTHS, spark, type Card } from './portfolio'
import type { WorkItem } from './work'

// Project page and planet click routing (item_222).

// Rows of the answer list that wait on the owner for one of `names` (mail has no project).
export function waitingFor(rows: AnswerRow[], names: readonly string[]): AnswerRow[] {
  return rows.filter((r) => r.kind !== 'mail' && names.includes(r.item.project))
}

const LIVE_GONE = new Set(['done', 'failed', 'limit'])
// Live agents of a project. The work feed resolves an agent's project (the hub session
// reports "crow (hub)"), so an agent named by a live work row counts too.
export function liveFor(agents: Agent[], names: readonly string[], work: WorkItem[] | null = null): Agent[] {
  const refs = new Set((work ?? [])
    .filter((w) => (w.kind === 'session' || w.kind === 'run') && names.includes(w.project) && !LIVE_GONE.has(w.state))
    .map((w) => w.source.ref))
  return agents.filter((a) => !LIVE_GONE.has(a.state ?? '') &&
    (names.includes(a.project) || refs.has(String(a.pid)) || (!!a.run_id && refs.has(a.run_id))))
}

// MRs of the work feed that wait on the owner (review asked, open threads), with their !ref.
export interface MrNeed { item: WorkItem; ref: string }
export const mrNeeds = (work: WorkItem[] | null, names: readonly string[]): MrNeed[] =>
  (work ?? []).filter((w) => w.kind === 'mr' && w.state === 'needs' && names.includes(w.project))
    .map((w) => ({ item: w, ref: /^[!#]\d+/.exec(w.title)?.[0] ?? /(\d+)\/?$/.exec(w.source.ref)?.[1] ?? '' }))

// Where a click on a project lands. Exactly one thing waiting on the owner opens it;
// nothing waiting and exactly one live session opens it on the Desk; else the project page.
// `names` holds every name the project goes by (card name and short).
export function planetTarget(page: string, names: readonly string[], rows: AnswerRow[], agents: Agent[], work: WorkItem[] | null = null): string {
  const w = waitingFor(rows, names)
  if (w.length === 1) return `/inbox?item=${encodeURIComponent(w[0].key)}`
  if (w.length === 0) {
    const live = liveFor(agents, names, work)
    if (live.length === 1) return `/desk?pid=${live[0].pid}`
  }
  return projectHref(page)
}

export const namesOfCard = (c: Card) => (c.short && c.short !== c.name ? [c.name, c.short] : [c.name])

// What /projects?p=<name> shows: one project, a system group, or nothing.
export type Page = { kind: 'project'; card: Card } | { kind: 'group'; name: string; cards: Card[] } | { kind: 'none' }

export function pageOf(name: string, cards: Card[]): Page {
  const card = cards.find((c) => c.name === name)
  if (card) return { kind: 'project', card }
  const members = cards.filter((c) => c.system === name)
  return members.length ? { kind: 'group', name, cards: members } : { kind: 'none' }
}

// Group page order: most waiting first, then worst health.
export function byUrgency(cards: Card[], rows: AnswerRow[]): Card[] {
  const need = (c: Card) => waitingFor(rows, namesOfCard(c)).length
  return [...cards].sort((a, b) => need(b) - need(a) || HEALTHS.indexOf(a.health.value) - HEALTHS.indexOf(b.health.value))
}

export interface Readout { label: string; value: string; sub?: string }

// Header readouts of board S1. No sprint data exists, so MRs stand in its cell.
export function readouts(c: Card, now: Date): Readout[] {
  const commits = spark(c.work, now, 30).reduce((a, b) => a + b, 0)
  const r = c.road
  return [
    { label: 'done', value: r && r.total ? `${r.done}` : '–', sub: r && r.total ? `of ${r.total}` : 'no roadmap' },
    { label: 'in flight', value: `${c.in_flight?.length ?? 0}` },
    { label: 'ready', value: `${c.ready?.length ?? 0}` },
    { label: 'MRs open', value: `${c.mrs?.open ?? 0}`, sub: c.mrs?.review ? `${c.mrs.review} to review` : undefined },
    { label: 'commits', value: `${commits}`, sub: '30 days' },
  ]
}
