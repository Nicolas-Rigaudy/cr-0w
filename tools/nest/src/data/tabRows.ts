import { promptOf } from './answered'
import { agentOf, PANE_IDS, panesOf, type Panes } from './deskPanes'
import type { Snapshot } from './feed'
import { answerOf, type AnswerRow } from './inbox'
import { dispatchOf } from './live'
import { workOf, type WorkItem } from './work'

// The rows a tab badge counts are the rows its page lists (item_292 AC3): the badge and
// the page read the same helpers.

// The Desk panes of a snapshot, as the Desk builds them.
export function deskPanesOf(s: Snapshot): Panes {
  const { agents, finished = [] } = dispatchOf(s.sections.dispatch)
  const queue = s.missions.filter((m) => m.state === 'queued' || m.state === 'preflight')
  return panesOf(workOf(s.sections.work), agents, queue, finished)
}

// Live failures: the failed rows of Needs you. A dismissed failure sits in Done and is not counted.
export const deskFailed = (p: Panes): WorkItem[] => p.needs.filter((w) => w.state === 'failed')

// The Desk filtered to its failed rows (/desk?failed=1, the Desk badge).
export function failedOnly(p: Panes): Panes {
  const out = Object.fromEntries(PANE_IDS.map((id) => [id, [] as WorkItem[]])) as unknown as Panes
  out.needs = deskFailed(p)
  return out
}
export const DESK_FAILED = '/desk?failed=1'

// Inbox rows: a prompt row shows only while its session still waits on a prompt the page can answer.
export function inboxRows(s: Snapshot): AnswerRow[] {
  const { agents } = dispatchOf(s.sections.dispatch)
  return answerOf(s).filter((r) => {
    const ag = r.kind === 'prompt' ? agentOf(r.item, agents) : undefined
    return !ag || (ag.state === 'waiting' && (!ag.prompt || !!promptOf(ag)))
  })
}

// Tab badges: Desk counts its failed rows and opens them, Inbox counts what waits for an answer.
// Ops keeps no badge.
export interface TabBadge { n: number; failed?: boolean; href?: string }
export function tabBadges(s: Snapshot | null): { desk?: TabBadge; inbox?: TabBadge } {
  if (!s) return {}
  return { desk: { n: deskFailed(deskPanesOf(s)).length, failed: true, href: DESK_FAILED }, inbox: { n: inboxRows(s).length } }
}

// The row a mission link opens (/desk?mission=<id>): the mission itself, else its latest run or session.
export function missionUnitOf(units: WorkItem[], id: string): WorkItem | undefined {
  return units.find((w) => w.kind === 'mission' && w.source.ref === id)
    ?? units.filter((w) => w.mission === id).sort((x, y) => (y.since ?? '').localeCompare(x.since ?? ''))[0]
}
