import type { Confirm } from '../ui/Sheet'
import type { WorkItem, WorkLand } from './work'

// What Desk and the Inbox share to land a finished run or open its MR (item_499).

// item_499: the confirm sheet of Land on main lists every commit that reaches main.
export function landText(w: WorkItem): Pick<Confirm, 'lead' | 'quote' | 'target' | 'note'> {
  const l = w.land!
  const commits = l.commits ?? []
  const other = commits.length - l.count
  const n = commits.length || l.count
  return {
    lead: `Land ${l.branch} of ${w.project} on ${l.main}, local and remote.`, quote: commits.length ? commits.join('\n') : undefined,
    target: [['project', w.project], ['branch', l.branch], ['onto', l.main], ['commits', String(n)],
      ...(l.state === 'stopped' ? [['stopped', l.reason || l.step || ''] as [string, string]] : [])],
    note: other === 1 ? `1 of these is another commit of the branch or of local ${l.main}. It goes too.`
      : other > 1 ? `${other} of these are other commits of the branch or of local ${l.main}. They go too.`
      : 'Rebase, check, then push. A failed step leaves main untouched.',
  }
}

// Land can be tapped: not while it lands or waits, nor when its branch is not known (item_550).
export const canLand = (l?: WorkLand) => !!l && (!l.state || l.state === 'stopped')

// The landing in flight of a unit: its own, or the one of a mission's run (item_543).
export const landingOf = (w: WorkItem) => [w, ...(w.attempts ?? [])].find((x) => x.land?.state === 'landing')?.land

// Its step and how long it has run: "check · 1:24".
export function landWhen(l: WorkLand, now: number): string {
  const s = l.since ? Math.max(0, Math.floor((now - Date.parse(l.since)) / 1000)) : NaN
  const run = Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : ''
  return [l.step || 'landing', run].filter(Boolean).join(' · ')
}

// The prompt of a session that fixes a stopped landing in the run's worktree.
export function fixPrompt(w: WorkItem): string {
  const l = w.land!
  return `Work in the worktree ${l.cwd || `of branch ${l.branch}`} (branch ${l.branch}). Landing it on ${l.main} stopped at ${l.step}: ${l.reason}. ` +
    `Fix the cause on ${l.branch} and commit. Do not push or merge: the owner lands it again from Desk.`
}

// The prompt of a repo session that opens the MR of a pushed work run, with the mr skill.
export function mrPrompt(w: WorkItem): string {
  const m = w.open_mr!
  const at = m.cwd ? ` in the worktree ${m.cwd}` : ''
  if (m.branch === 'main' || m.branch === 'master') {
    return `/mr The run committed on ${m.branch}${at}. Move its commits to a new branch and open the MR from it. Ask before resetting ${m.branch}.`
  }
  return `/mr Open the MR for branch ${m.branch}${at}.`
}
