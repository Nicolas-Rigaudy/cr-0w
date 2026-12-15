import { sameDay } from '../format'
import type { SectionBody } from './types'

// The MRs page (item_225) over the crow-mrs section (logics/specs/script_contract/schemas/mrs.schema.json).
// Fields marked "not in crow-mrs yet" render when present and stay hidden otherwise.

export type Pipeline = 'passed' | 'failed' | 'running' | 'none'
export type MrRole = 'AUTHOR' | 'REVIEWER' | 'ASSIGNEE' | ''

// One pipeline job (crow-mrs jobs): allowed marks a job that may fail, reason the forge's failure reason.
export interface MrJob { name: string; state: Pipeline | 'skipped' | 'manual'; duration?: string; stage?: string; allowed?: boolean; reason?: string }
export interface MrReply { author: string; at: string; body: string }
export interface MrThread {
  id?: string; path?: string; line?: number; author: string; at: string; body: string; resolved: boolean
  resolved_by?: string; resolved_at?: string; replies?: MrReply[]
}
// One thing that happened on the MR (crow-mrs show history), oldest first.
export type MrEventKind = 'push' | 'approve' | 'unapprove' | 'request' | 'ready' | 'draft' | 'review' | 'merge'
  | 'comment' | 'bot' | 'thread' | 'reply' | 'resolve' | 'end'
export interface MrEvent { at: string; who: string; kind: MrEventKind; text: string; commits?: Array<{ sha: string; title: string }>; thread?: string; head?: string }

export interface Mr {
  project: string
  name: string
  scope: string
  forge: string
  repo: string
  number: number
  ref: string
  title: string
  author: string
  role: MrRole
  draft: boolean
  // The owner already approved it (reviewer rows only).
  approved: boolean
  pipeline: Pipeline
  updated: string
  created: string
  branch: string
  target: string
  url: string
  threads_open: number
  threads_resolved: number
  // Pipeline details (crow-mrs, item_383): the head pipeline id (GitLab), its jobs and the first failure line.
  pipeline_id?: number
  jobs?: MrJob[]
  failure?: string
  // Not in crow-mrs yet.
  approvals?: { given: number; required: number }
  reviewers?: string[]
  threads?: MrThread[]
  merged_at?: string
  // A peer review ended on this head (crow-review-run act): out of To review until the author pushes.
  reviewed?: { as: 'approved' | 'waiting'; at: string }
  // A peer review ended on an older head: the author pushed since, the MR is back to the owner.
  rereview?: { as: 'approved' | 'waiting'; at: string; head: string }
}

export interface MrBranch { project: string; name?: string; scope: string; branch: string; ahead: number }

// One review ledger row (local/reviews/common.md and the project ledger). Not in crow-mrs yet.
export interface Pattern {
  pattern: string
  count: number
  // The last MR that hit it and when.
  last?: string
  at?: string
  // MR refs a review run matched against it.
  hits?: string[]
}

export interface MrsData {
  off: boolean
  stale: boolean
  error?: string
  review: Mr[]
  mine: Mr[]
  merged: Mr[]
  branches: MrBranch[]
  patterns: Record<string, Pattern[]>
  projects: string[]
}

const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const arr = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : [])
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0)
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const PIPES: Pipeline[] = ['passed', 'failed', 'running', 'none']
const ROLES: MrRole[] = ['AUTHOR', 'REVIEWER', 'ASSIGNEE']

export function mrOf(v: unknown): Mr {
  const r = obj(v)
  const pipe = str(r.pipeline) as Pipeline
  const role = str(r.role).toUpperCase() as MrRole
  const forge = str(r.forge)
  const number = num(r.number)
  return {
    ...(r as Partial<Mr>),
    project: str(r.project), name: str(r.name) || str(r.project), scope: str(r.scope), forge, repo: str(r.repo), number,
    ref: str(r.ref) || `${forge === 'github' ? '#' : '!'}${number}`, title: str(r.title), author: str(r.author),
    role: ROLES.includes(role) ? role : '', draft: !!r.draft, approved: !!r.approved, pipeline: PIPES.includes(pipe) ? pipe : 'none',
    updated: str(r.updated), created: str(r.created), branch: str(r.branch), target: str(r.target), url: str(r.url),
    threads_open: num(r.threads_open), threads_resolved: num(r.threads_resolved),
  }
}

// Mine needs the owner when its pipeline failed or a thread is open.
export const needsYou = (m: Mr) => m.role === 'AUTHOR' && (m.pipeline === 'failed' || m.threads_open > 0)
const t = (iso: string) => Date.parse(iso) || 0

export function mrsOf(b: SectionBody | undefined, now: Date): MrsData {
  const d = obj(b?.data)
  const rows = arr<unknown>(d.mrs).map(mrOf)
  // To review: ready MRs the owner has not approved yet, the oldest wait first (unblock devs first).
  // A review the owner ended (waiting on the author) goes last.
  const review = rows.filter((m) => m.role !== 'AUTHOR' && !m.draft && !m.approved)
    .sort((a, c) => Number(!!a.reviewed) - Number(!!c.reviewed) || t(a.updated) - t(c.updated))
  // Mine: what needs the owner first, then the oldest.
  const mine = rows.filter((m) => m.role === 'AUTHOR').sort((a, c) => Number(needsYou(c)) - Number(needsYou(a)) || t(a.updated) - t(c.updated))
  const merged = arr<unknown>(d.merged).map(mrOf).filter((m) => m.merged_at && sameDay(new Date(m.merged_at), now))
    .sort((a, c) => t(c.merged_at!) - t(a.merged_at!))
  const branches = arr<Record<string, unknown>>(d.branches).map((x) => ({ ...x, project: str(x.project), scope: str(x.scope), branch: str(x.branch), ahead: num(x.ahead) }) as MrBranch)
  const patterns: Record<string, Pattern[]> = {}
  for (const [k, v] of Object.entries(obj(d.patterns))) patterns[k] = arr<Pattern>(v)
  const projects = [...new Set([...rows, ...merged].map((m) => m.project))].sort()
  return { off: !!b?.off || !!d.off, stale: !!b?.stale && !!b?.error, error: b?.error, review, mine, merged, branches, patterns, projects }
}

// The ledger rows for one MR's project: the common ledger plus the project one, newest hit first.
export function patternsFor(d: MrsData, m: Mr): Pattern[] {
  const rows = [...(d.patterns[m.project] ?? []), ...(d.patterns.common ?? [])]
  return rows.map((p, i) => ({ p, i })).sort((a, c) => t(c.p.at ?? '') - t(a.p.at ?? '') || a.i - c.i).map((x) => x.p)
}
export const hitsOf = (ps: Pattern[], m: Mr) => ps.filter((p) => p.hits?.includes(m.ref))

export interface MrsCounts { review: number; needs: number; waiting: number; merged: number }
export function countsOf(d: MrsData): MrsCounts {
  const needs = d.mine.filter(needsYou).length
  return { review: d.review.filter((m) => !m.reviewed).length, needs, waiting: d.mine.length - needs, merged: d.merged.length }
}

// A project filter keeps the rows, branches and counts of that project.
export function onlyProject(d: MrsData, p: string): MrsData {
  if (!p) return d
  const f = (m: { project: string }) => m.project === p
  return { ...d, review: d.review.filter(f), mine: d.mine.filter(f), merged: d.merged.filter(f), branches: d.branches.filter(f) }
}

// Prompts of the session actions. The review-threads skill reads the MR from its URL.
export const threadsPrompt = (m: Mr) => `/review-threads ${m.url || `${m.project} ${m.ref}`}`
export const branchPrompt = (b: MrBranch) => `/mr ${b.branch}`

// Gundam text tags (item_304, design-system/mrs). Tones are the state fills: t review, f failed,
// d passed or merged, w running, q quiet.
export type MrTone = 'w' | 'n' | 'f' | 'd' | 'q' | 't' | 'x'
export function mrsTag(m: Mr): { tag: string; tone: MrTone } {
  if (m.merged_at) return { tag: 'MRGD', tone: 'd' }
  if (m.role !== 'AUTHOR' && m.rereview && !m.reviewed) return { tag: 'RERV', tone: 't' }
  if (m.role !== 'AUTHOR') return m.reviewed ? { tag: m.reviewed.as === 'approved' ? 'APRV' : 'WAIT', tone: 'q' } : { tag: 'REVW', tone: 't' }
  if (m.draft) return { tag: 'DRFT', tone: 'q' }
  switch (m.pipeline) {
    case 'failed': return { tag: 'FAIL', tone: 'f' }
    case 'passed': return { tag: 'PASS', tone: 'd' }
    case 'running': return { tag: 'RUN', tone: 'w' }
    default: return { tag: 'OPEN', tone: 'q' }
  }
}
export const JOB_TAG: Record<MrJob['state'], string> = { passed: 'PASS', failed: 'FAIL', running: 'RUN', none: 'NEXT', skipped: 'SKIP', manual: 'HOLD' }

const CI_SAY: Record<Pipeline, string> = { passed: 'CI passed', failed: 'CI failed', running: 'CI running', none: '' }
// The first failed job that may not fail, from the live jobs.
export const failedJob = (m: Mr) => m.jobs?.find((j) => j.state === 'failed' && !j.allowed)?.name ?? ''
// Why an MR needs the owner (item_383): the red pipeline and its job, then the open threads.
export function mrReason(m: Mr): string[] {
  const out: string[] = []
  if (m.pipeline === 'failed') out.push(failedJob(m) ? `pipeline failed: ${failedJob(m)}` : 'pipeline failed')
  if (m.threads_open) out.push(`${m.threads_open} thread${m.threads_open > 1 ? 's' : ''} open`)
  return out
}
// The row sub line: project, then the author on review rows, then what holds the MR.
export function mrSub(m: Mr, merged?: string): string {
  if (m.merged_at) return [m.name, merged && `merged ${merged}`].filter(Boolean).join(', ')
  const threads = m.threads_open ? `${m.threads_open} thread${m.threads_open > 1 ? 's' : ''} open` : ''
  if (needsYou(m)) return [m.name, m.draft && 'draft', ...mrReason(m)].filter(Boolean).join(', ')
  if (m.role !== 'AUTHOR' && m.rereview && !m.reviewed) return [m.name, m.author, 'pushed since your review', threads].filter(Boolean).join(', ')
  if (m.role !== 'AUTHOR' && m.reviewed) return [m.name, m.author, m.reviewed.as === 'approved' ? 'approved' : 'waiting on the author'].join(', ')
  if (m.role !== 'AUTHOR') return [m.name, m.author, m.draft ? 'draft' : CI_SAY[m.pipeline], threads].filter(Boolean).join(', ')
  if (m.pipeline === 'passed' && !m.threads_open) return [m.name, m.draft ? 'draft' : 'waiting on review'].join(', ')
  return [m.name, m.draft && 'draft', CI_SAY[m.pipeline], threads].filter(Boolean).join(', ')
}

// Where the MR stands: the steps of its flow, the current one, a plain sentence and whose move it is.
export interface MrWhere { steps: string[]; at: number; say: string; you: boolean }
const REVIEW_STEPS = ['Review asked', 'You reviewed', 'Author fixing', 'Back to you', 'Approved']
const MINE_STEPS = ['Draft', 'CI', 'In review', 'Fix threads', 'Approved']
export function whereOf(m: Mr, hm: (iso: string) => string): MrWhere {
  const threads = m.threads_open || m.threads_resolved ? `${m.threads_resolved} of ${m.threads_open + m.threads_resolved} threads resolved` : ''
  if (m.role !== 'AUTHOR') {
    const steps = REVIEW_STEPS
    if (m.approved || m.reviewed?.as === 'approved') return { steps, at: 4, say: 'You approved it. The author merges.', you: false }
    if (m.draft) return { steps, at: 0, say: `${m.author} keeps it as a draft.`, you: false }
    if (m.reviewed) return { steps, at: 2, say: `You ended your review at ${hm(m.reviewed.at)}. Waiting on ${m.author} to push fixes.${threads ? ` ${threads}.` : ''}`, you: false }
    if (m.rereview) return { steps, at: 3, say: `${m.author} pushed after your review of ${hm(m.rereview.at)}.${threads ? ` ${threads}.` : ''} Your turn to look again.`, you: true }
    return { steps, at: 0, say: `${m.author} asked for your review.`, you: true }
  }
  const steps = MINE_STEPS
  if (m.draft) return { steps, at: 0, say: 'Draft. Mark it ready to ask for a review.', you: true }
  if (m.pipeline === 'failed') return { steps, at: 1, say: `CI failed${failedJob(m) ? ` on ${failedJob(m)}` : ''}. Fix it before review.`, you: true }
  if (m.pipeline === 'running') return { steps, at: 1, say: 'CI is running.', you: false }
  if (m.threads_open) return { steps, at: 3, say: `${m.threads_open} open thread${m.threads_open > 1 ? 's' : ''} to answer.`, you: true }
  if (m.approvals && m.approvals.required && m.approvals.given >= m.approvals.required) return { steps, at: 4, say: 'Approved. Ready to merge.', you: true }
  return { steps, at: 2, say: `Waiting on review${m.reviewers?.length ? ` from ${m.reviewers.join(', ')}` : ''}.`, you: false }
}

// The events after the owner's last review end (all of them when there is none), newest first.
export function sinceReview(history: MrEvent[] | undefined): { since: string; events: MrEvent[] } {
  const h = history ?? []
  let i = -1
  h.forEach((e, k) => { if (e.kind === 'end') i = k })
  return { since: i >= 0 ? h[i].at : '', events: h.slice(i + 1).reverse() }
}
