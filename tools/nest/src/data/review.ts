// The review of one MR (item_301): what GET /api/reviews answers (crow-mrs show, core review.go)
// and the helpers the Review tab draws from. The findings file schema is runbooks/review-findings.md.
import type { Mr, MrEvent, MrThread } from './mrs'

export type ReviewMode = 'peer' | 'self' | 'threads'
export type Severity = 'blocking' | 'suggestion' | 'nit' | 'question'
export type Decision = 'accept' | 'refuse' | 'edit' | 'chat' | 'pending'
export type FindingState = 'pending' | 'accepted' | 'refused' | 'edited' | 'chat'
export type RunState = 'running' | 'done' | 'failed'

export interface Finding {
  id: string
  title: string
  severity: Severity
  path?: string
  line?: number
  body: string
  comment?: string
  fix?: string
  pattern?: string
  seen?: number
  state: FindingState
  note?: string
  apply?: { status: string; detail?: string }
  posted?: { at: string; text: string; ref?: string }
  thread?: { id: string; author?: string; path?: string; line?: number; body?: string }
  agree?: string
}

export interface ReviewRun {
  id?: string
  state: RunState
  reason?: string
  model?: string
  mode?: ReviewMode | ''
  summary?: string
  // A peer review ended: approved on the forge, or waiting on the author's next push.
  finished?: { as: 'approved' | 'waiting'; at: string; head?: string }
  started_at?: string
  ended_at?: string
  // 'session' when a review-threads session recorded the table (item_471).
  source?: string
}
export interface ApplyRun { id?: string; state: RunState; reason?: string; commit?: string; pushed?: { commit?: string; at?: string }; warnings?: string[] }
export interface ReviewFile { path: string; add: number; del: number; diff: string }
// Optional per-area verdict (not in the findings file yet): meters show only when present.
export interface ReviewArea { name: string; score: number; say: string; findings?: string[] }

export interface Review {
  files: ReviewFile[]
  threads: Array<MrThread & { id: string; path: string; line: number }>
  // What happened on the MR, oldest first (crow-mrs show history).
  history?: MrEvent[]
  findings: Finding[]
  review: ReviewRun | null
  apply: ApplyRun | null
  findings_file: string
  areas?: ReviewArea[]
}

export interface ReviewAction {
  id: string
  kind: 'push' | 'comment' | 'reply' | 'resolve' | 'approve' | 'wait'
  title: string
  text: string
  warnings: string[]
  cmd: string[]
  hash: string
}

// The review commit before its push (item_315): what changed, and the push when it is not out yet.
export interface ReviewCommit {
  commit: string
  subject: string
  warnings: string[]
  pushed: { commit?: string; at?: string } | null
  files: { path: string; added: string; removed: string }[]
  patch: string
  push: ReviewAction | null
}

export interface ReviewRef { repo: string; number: number }
export interface ReviewStart extends ReviewRef { mode: ReviewMode; branch?: string; account?: string }

export const EMPTY_REVIEW: Review = { files: [], threads: [], findings: [], review: null, apply: null, findings_file: '' }

// Peer on someone else's MR, threads on your own with open threads, self otherwise.
export const modeOf = (m: Pick<Mr, 'role' | 'threads_open'>): ReviewMode =>
  m.role !== 'AUTHOR' ? 'peer' : m.threads_open > 0 ? 'threads' : 'self'

export const MODE_SAY: Record<ReviewMode, string> = {
  peer: 'Reviews the diff and drafts comments for the author.',
  self: 'Reviews your own diff and drafts fixes you can apply.',
  threads: 'Checks each open thread and drafts a fix and a reply.',
}

// Kind tags stay neutral (rule 17): the colour belongs to the state.
export const SEV_TAG: Record<Severity, string> = { blocking: 'BLCK', suggestion: 'SUGG', nit: 'NIT', question: 'QSTN' }
export const STATE_TAG: Record<FindingState, [string, string] | null> = {
  pending: null, accepted: ['ACPT', 'd'], edited: ['EDIT', 'd'], refused: ['RFSD', 'x'], chat: ['ASK', 't'],
}

export const label = (f: Finding) => f.id.toUpperCase()
export const decided = (f: Finding) => f.state !== 'pending' && f.state !== 'chat'
// A table a review-threads session recorded: apply refuses it (fixes happen in the session), so the tab
// offers no Edit (edited) or Ask crow (chat) there (item_471).
export const fromSession = (r: Pick<Review, 'review'>) => r.review?.source === 'session'
export const needsApply = (mode: ReviewMode | '' | undefined) => mode === 'self' || mode === 'threads'
// The text that would post: the owner's note on an edit, crow's comment otherwise.
export const postText = (f: Finding) => ((f.state === 'edited' ? f.note : f.comment) ?? '').trim()

export const running = (r: Review) => r.review?.state === 'running' || r.apply?.state === 'running'

export type Step = 'summary' | 'findings' | 'apply' | 'send'

// The end of a peer review: approve or wait on the author. They close the review, outside the send batch.
export const ends = (a: ReviewAction) => a.kind === 'approve' || a.kind === 'wait'
// crow's call on a peer review: blocking comments ask for changes, else it can be approved.
export function verdictOf(r: Review): { say: 'approve' | 'changes'; blocking: string[]; line: string } {
  const block = r.findings.filter((f) => f.severity === 'blocking' && (f.state === 'accepted' || f.state === 'edited')).map(label)
  return block.length
    ? { say: 'changes', blocking: block, line: `Changes needed: ${block.join(', ')} ${block.length === 1 ? 'is' : 'are'} blocking.` }
    : { say: 'approve', blocking: [], line: 'Can approve: no blocking comment.' }
}

// Where the review stands: the step to show first and the owner's next move.
export function stageOf(r: Review): { step: Step; move: string; say: string } {
  const run = r.review
  if (!run) return { step: 'summary', move: 'Start the review', say: 'No review run on this MR yet.' }
  if (run.state === 'running') return { step: 'summary', move: 'Wait for crow', say: 'The review is running. This page refreshes every 20 s.' }
  if (run.state === 'failed') return { step: 'summary', move: 'Start the review again', say: run.reason || 'The review run failed.' }
  const open = r.findings.filter((f) => !decided(f))
  if (open.length) {
    const first = label(open[0])
    const rest = open.length > 1 ? `, then ${open.length === 2 ? label(open[1]) : `${label(open[1])} to ${label(open[open.length - 1])}`}` : ''
    return { step: 'findings', move: `Decide ${first}${rest}`, say: 'Accept, refuse, edit or ask crow. Nothing posts before Apply and send.' }
  }
  const toFix = r.findings.filter((f) => (f.state === 'accepted' || f.state === 'edited') && f.fix)
  if (needsApply(run.mode) && toFix.some((f) => !f.apply || f.apply.status === 'failed')) {
    if (r.apply?.state === 'running') return { step: 'apply', move: 'Wait for the fixes', say: 'crow is applying the accepted fixes.' }
    if (toFix.some((f) => f.apply?.status === 'failed')) return { step: 'apply', move: 'Apply again', say: 'A fix did not apply. Its reason is under it.' }
    return { step: 'apply', move: 'Apply the accepted fixes', say: 'crow commits them in the review worktree. Nothing is pushed yet.' }
  }
  if (needsApply(run.mode) && r.apply?.state === 'done' && r.apply.commit && !r.apply.pushed)
    return { step: 'send', move: 'Review the commit, then push', say: 'One local commit. Replies and resolves send after the push.' }
  if (run.mode === 'peer' && !r.findings.some((f) => (f.state === 'accepted' || f.state === 'edited') && !f.posted && postText(f))
    && r.findings.some((f) => f.posted)) {
    const fin = run.finished
    if (fin) return { step: 'send', move: fin.as === 'approved' ? 'Approved' : 'Waiting on the author', say: 'The MR comes back to To review when the author pushes.' }
    return { step: 'send', move: 'Approve or wait on the author', say: verdictOf(r).line }
  }
  return { step: 'send', move: 'Check the batch, then send', say: 'Nothing is posted yet.' }
}

export interface DiffLine { n: number; old?: number; kind: '+' | '-' | ' '; text: string }

// New-side line numbers of a unified diff; removed lines carry the old number only.
export function diffLines(diff: string): DiffLine[] {
  const out: DiffLine[] = []
  let o = 0
  let n = 0
  for (const raw of diff.split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
    if (h) { o = Number(h[1]); n = Number(h[2]); continue }
    if (!n || raw.startsWith('\\')) continue
    const kind = raw[0]
    if (kind === '+') out.push({ n: n++, kind: '+', text: raw.slice(1) })
    else if (kind === '-') out.push({ n: 0, old: o++, kind: '-', text: raw.slice(1) })
    else if (kind === ' ') { out.push({ n: n++, old: o++, kind: ' ', text: raw.slice(1) }); }
  }
  return out
}

// The lines around a finding: `around` before it and after it, from its file's diff.
export function excerpt(r: Review, f: Finding, around = 5): { lines: DiffLine[]; at: number } | null {
  const file = f.path ? r.files.find((x) => x.path === f.path) : undefined
  if (!file || !f.line) return null
  const all = diffLines(file.diff)
  const i = all.findIndex((l) => l.n === f.line)
  if (i < 0) return null
  const from = Math.max(0, i - around)
  return { lines: all.slice(from, i + around + 1), at: i - from }
}

// The verdict rows when the run gives no per-area scores: one row per severity present.
export function severityRows(fs: Finding[]): Array<{ sev: Severity; ids: string[] }> {
  const order: Severity[] = ['blocking', 'question', 'suggestion', 'nit']
  return order.map((sev) => ({ sev, ids: fs.filter((f) => f.severity === sev).map(label) })).filter((r) => r.ids.length)
}

export const SEV_SAY: Record<Severity, string> = { blocking: 'Blocking', question: 'Questions', suggestion: 'Suggestions', nit: 'Nits' }

export const shortPath = (p: string) => p.split('/').slice(-2).join('/')
