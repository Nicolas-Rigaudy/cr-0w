import type { Decision, Review, ReviewAction, ReviewCommit, ReviewRef, ReviewStart } from './review'
import type { AskCards, InboxVerb, Mission, SectionBody } from './types'

// Live sessions, dispatch runs and Today mail (item_170). Shapes are the parts of
// the script sections Nest reads (logics/specs/script_contract); actions are the
// core POST routes of tools/crow-core/internal/api/live.go.

export interface BackgroundTask { kind: string; label?: string | null; started_at?: string | null }

// One agent of `crow-runs json`: an interactive session or a background run.
export interface Agent {
  kind: 'session' | 'run'
  pid: number
  account: string
  project: string
  cwd: string
  branch?: string | null
  // Size of the last turn's context (item_503).
  context_tokens?: number | null
  session_id?: string | null
  run_id?: string | null
  label?: string | null
  title?: string | null
  // working, waiting, setup, idle, or from cdx hooks (item_335): done, failed, limit.
  state?: string
  state_reason?: string | null
  // limit: when the account resets (epoch seconds).
  reset_at?: number | null
  started_at?: string | null
  last_action?: string | null
  // The last tool call in full (item_419): drives the work scene on the live fold.
  last_tool?: LastTool | null
  last_prompt?: string | null
  last_activity_s?: number | null
  projects?: Array<{ name: string; share_pct?: number }> | null
  recent?: Array<{ action: string; ts: string }> | null
  // Background tasks still running (item_475): agent, command, monitor or workflow.
  background_tasks?: BackgroundTask[] | null
  prompt?: Prompt | null
  // tmux session holding a headless Nest session (item_188); attach opens a terminal on it.
  tmux?: string | null
  // cdx launcher pid: an ask records it to find its session again (item_470).
  launcher_pid?: number | null
  // Prompt cache of a Claude session (item_470): hot until its TTL ends, resume cost when cold.
  cache?: CacheView | null
}

// crow-runs agents[].cache: hot while the prompt cache lives, cold_in_s until it cools,
// resume_usd the cost of re-reading context_tokens at the cache-write price. hot, ttl_s and
// cold_in_s are null when no recent turn wrote cache (TTL unknown).
export interface CacheView {
  hot: boolean | null
  ttl_s: number | null
  cold_in_s: number | null
  context_tokens: number
  resume_usd: number | null
}

// crow-runs last_tool: the last tool call with its arguments and, once it returned, a short result.
export interface LastTool {
  name: string
  command?: string | null
  file?: string | null
  pattern?: string | null
  description?: string | null
  at?: string | null
  result?: {
    error: boolean
    lines: number
    head: string[]
    counts?: { passed: number; failed: number; skipped: number; first_failed?: string | null } | null
  } | null
}

// A finished turn left at the prompt (cdx idle_prompt): idle, not an ask (owner, 02/12).
export const agentIdle = (a: Agent) => a.state === 'waiting' && a.state_reason === 'idle_prompt'

// A session that needs the owner: an open ask or approval, stuck on setup, or a failed turn (cdx).
export const agentNeeds = (a: Agent) =>
  (a.state === 'waiting' && !agentIdle(a)) || a.state === 'setup' || a.state === 'failed'

// Short word for an agent state: limit shows its reset clock, failed its reason.
export function agentSaid(a: Agent): string {
  if (a.state === 'setup') return 'waits on setup'
  if (a.state === 'failed') return a.state_reason ? `failed: ${a.state_reason}` : 'failed'
  if (a.state === 'limit') {
    const at = a.reset_at ? new Date(a.reset_at * 1000) : null
    return at ? `paused, back ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : 'paused on limit'
  }
  if (agentIdle(a)) return 'idle'
  return agentNeeds(a) ? 'waits' : a.state ?? 'working'
}

// The permission prompt a waiting session shows (item_174, crow-prompt). work_approval
// names the work project of a push or MR: allowed only on its exact text (item_462).
export interface Prompt {
  id: string
  tool: string
  detail: string
  description?: string | null
  work_approval?: string | null
  // The command was longer than crow-prompt keeps: a work approval never takes Allow then.
  truncated?: boolean
  // Label of the agent whose message asked for this action (item_333); the owner answers in the session.
  agent_origin?: string | null
  options: Array<{ key: 'allow' | 'deny'; label: string }>
  // AskUserQuestion (item_193): the questions in order; deny is Cancel, answers go through ask().
  questions?: Question[] | null
}

export interface Question {
  header: string
  question: string
  multiSelect: boolean
  options: Array<{ label: string; description?: string | null }>
}

// One answer per question: 0-based option indexes, or a free "Other" text (with the
// options also ticked on a multiSelect).
export type AskAnswer = number[] | { other: string; options?: number[] }

export interface Dispatch {
  slots: { busy: number; max: number }
  agents: Agent[]
  // Runs that ended in the last days, newest first (crow-runs json).
  finished?: FinishedRun[]
}

export interface FinishedRun {
  run_id: string
  project: string
  label?: string | null
  account?: string | null
  status: string
  ended_at?: string | null
}

// A Logics backlog item ready to build (crow-ready json).
export interface ReadyItem {
  project: string
  ref: string
  title: string
  path: string
  progress?: string
  modified: string
}

// A resumable conversation of `crow-sessions json`.
export interface Resumable {
  conversation_id: string
  account: string
  cwd: string
  project: string
  branch?: string | null
  limit?: string | null
  // Epoch seconds.
  resets_at?: number | null
  last_prompt?: string | null
  // Last transcript event, RFC 3339.
  last_event?: string | null
  // Already moved to another account (crow-relaunch).
  relaunched?: unknown
}

// scope is set on a scoped snapshot (item_206): the mailbox the row came from.
export interface Mail {
  id: string
  subject: string
  from?: string
  scope?: 'work' | 'perso'
  // Set by mailOf: the Outlook list the mail came from.
  flag?: 'flagged' | 'important'
}

// GET /api/today/{id}/thread (item_224): the mail's thread from crow-today, newest first.
export interface MailMessage {
  at: string
  from: string
  address: string
  to: string
  cc: string
  body: string
}
export interface MailThread {
  subject: string
  messages: MailMessage[]
}

export interface Account {
  name: string
  policy: string
}

// The reply of POST /missions/{id}/cancel: the mission plus a warning per run the kill
// failed on. The mission is cancelled; a warned run may still be alive.
export type CancelReply = Mission & { warnings?: string[] }

// The reply of every live action: the event core wrote to actions.jsonl.
export interface LiveReply {
  ts: string
  actor: string
  surface: string
  action: string
  target: string
  text?: string
  account?: string
  project?: string
  ok: boolean
  code: number
  message: string
  run_id?: string
  // start and resume: the detached tmux session the session runs in (item_188, item_240).
  tmux?: string
}

// The Terminal tab (item_240): the tmux screen of a session from `crow-screen show`. Lines
// keep their ANSI SGR codes; the cursor is 0-based within cols x rows.
export interface Screen {
  lines: string[]
  cols: number
  rows: number
  cursor: { x: number; y: number; shown: boolean }
  // Lines above the screen at the start of lines (none on the alternate screen).
  history?: number
}

// One key for the session's pane: a tmux key name (Enter, C-c, Up...) or literal text.
export type TermKey = { key: string } | { text: string }

export interface NewSession { project: string; account?: string; prompt?: string }
// The session a backlog item starts (item_330, crow-start-item prompt): prompt is the exact text sent.
export interface ItemPrompt { project: string; ref: string; short: string; title: string; status: string; request: string; path: string; prompt: string }
// GET /api/rescue/{account} (item_366). open: still running, closed once its copy is up.
export interface RescuePreview {
  source: string
  target: string
  sessions: Array<{ id: string; cwd: string; why: string; prompt: string; open: boolean }>
  left: Array<{ id: string; why: string }>
}
export interface NewRun { project: string; label: string; prompt: string; model?: string; account?: string }

// Each call resolves with the reply or rejects with an ApiError (4xx/5xx).
export type QueueReply = Pick<LiveReply, 'ok' | 'action' | 'target' | 'message'>

// The queue (item_525, core internal/api/queue_entries.go): when a start may run, and what core
// expects for it. The preview queues nothing.
export type When = 'now' | 'next' | 'tonight' | 'daily'
export interface StartWhen { when: When; at?: string; account?: string }
export interface StartPreview { project: string; account?: string; expected_start?: string; reason?: string }
export interface QueueEntry { id: string; title?: string; when: When; not_before?: string }

export interface Actions {
  send(pid: number, text: string): Promise<LiveReply>
  interrupt(pid: number): Promise<LiveReply>
  // confirm: the exact prompt text the owner allowed, required on a work approval (item_462).
  answer(pid: number, prompt: string, option: 'allow' | 'deny', confirm?: string): Promise<LiveReply>
  ask(pid: number, prompt: string, answers: AskAnswer[]): Promise<LiveReply>
  stop(pid: number): Promise<LiveReply>
  // Opens a terminal window on the desktop attached to the session's tmux session (item_188).
  attach(pid: number): Promise<LiveReply>
  // Terminal tab (item_240, core terminal.go): read the pane, type into it, size it.
  screen(pid: number): Promise<Screen>
  keys(pid: number, keys: TermKey[]): Promise<unknown>
  resize(pid: number, cols: number, rows: number): Promise<unknown>
  resume(id: string, account?: string): Promise<LiveReply>
  /** What a rescue of this account's cut sessions would move, and to which account (item_366). */
  rescuePreview(account: string): Promise<RescuePreview>
  /** Move these sessions to `to`; nothing outside the list moves. */
  rescue(account: string, to: string, sessions: string[]): Promise<LiveReply>
  start(s: NewSession): Promise<LiveReply>
  /** The prompt a start of this backlog item sends (item_330); 409 when there is no such item. */
  itemPrompt(project: string, ref: string): Promise<ItemPrompt>
  /** Start a session on the item's prompt and mark it In progress; account undefined = dispatch policy. */
  startItem(project: string, ref: string, account?: string): Promise<LiveReply>
  /** Pin a project's health for 7 days with a one-line reason (item_329, crow-portfolio pin). */
  pinHealth(project: string, health: string, reason: string): Promise<LiveReply>
  /** Drop the pin; 409 when there is none. */
  unpinHealth(project: string): Promise<LiveReply>
  dispatch(r: NewRun): Promise<LiveReply>
  stopRun(runId: string): Promise<LiveReply>
  /** Start a finished run again on its prompt, account and worktree (crow-runs retry). */
  retryRun(runId: string, account?: string): Promise<LiveReply>
  /** Resume a run its budget cut (item_486): same conversation, twice the budget, that run only. */
  continueRun(runId: string): Promise<LiveReply>
  /** Mark a finished run dismissed: it leaves needs and stays in history (crow-runs dismiss). */
  dismissRun(runId: string): Promise<LiveReply>
  /** Push a finished run's branch to its remote (item_391); 403 on main of a work repo. */
  pushRun(runId: string): Promise<LiveReply>
  /** Land a finished personal run on main (item_499): 202 at once, the work feed shows it landing. */
  landRun(runId: string): Promise<LiveReply>
  mail(id: string, verb: 'done' | 'snooze'): Promise<LiveReply>
  /** The mail's thread, newest first (item_224). */
  mailThread(id: string): Promise<MailThread>
  /** Save a reply draft in Outlook Drafts (crow-mail-draft checks run); nothing is sent. 409 when a check fails. */
  mailDraft(id: string, text: string, all: boolean): Promise<LiveReply>
  // Mission actions (item_168, core internal/api/actions.go). Replies differ per route;
  // callers only refetch. version is the mission version the owner saw (409 when older).
  // words are answer points, one per question ("q1: url"), written ahead of text (item_423).
  missionAnswer(mission: string, item: string, verb: InboxVerb, text: string, version: number, words?: string[]): Promise<unknown>
  missionStop(mission: string): Promise<unknown>
  // Queues a mission paused by its budget; the next run gets twice the budget, that run only (item_486).
  missionContinue(mission: string): Promise<unknown>
  // A note for the mission's next run (item_447): the brief and resume prompt list it.
  missionNote(mission: string, text: string): Promise<unknown>
  // A reply to a mission with no row to answer (item_461): done, failed, or parked on a
  // report that did not parse. Core writes it to answers.vN.md and queues the mission.
  missionReply(mission: string, text: string, version: number): Promise<unknown>
  // Cancel replies with the mission plus warnings: one per run the kill failed on (item_279).
  missionCancel(mission: string, reason?: string): Promise<CancelReply>
  // Queue order (item_272): a place (1 = head) or one step; next = place 1; start = now, past the run cap.
  missionMove(mission: string, to: number | 'up' | 'down'): Promise<unknown>
  missionNext(mission: string): Promise<unknown>
  missionStart(mission: string): Promise<unknown>
  // question: the text shown for an AFK decision; core answers 409 when the row holds another one.
  inboxHide(item: string, question?: string): Promise<unknown>
  // A crow ask (item_348, core internal/api/actions.go): the option numbers or the
  // owner's words; core sends them to the asking session.
  // Cards (item_349) carry the picks with their notes, Other and a general note.
  askAnswer(ask: string, answer: string | AskCards): Promise<unknown>
  // Answers a work approval (item_175): hash is the one of the text on screen, 409 when it changed.
  approvalAnswer(approval: string, verb: 'approve' | 'reject', hash: string, note: string): Promise<unknown>
  // Answers an AFK decision row (item_353): option is the number (1 = first). Core appends
  // the pick and the note to local/state/afk/decisions-<date>.md. question: as for inboxHide.
  decisionAnswer(decision: string, option: string, note: string, question?: string): Promise<unknown>
  // Ops queue (item_190, core internal/api/queue.go): routines through crow-routine,
  // AFK job files under local/state/afk (id "job-x.md" or "queued/job-x.md").
  // account runs the routine once on that account (run only).
  routine(unit: string, verb: 'run' | 'pause' | 'resume', account?: string): Promise<LiveReply>
  afkRead(id: string): Promise<{ id: string; text: string }>
  afkSave(id: string, text: string): Promise<LiveReply>
  afkSkip(id: string): Promise<LiveReply>
  // A queued start that failed for good (item_555): queue it again, or dismiss it (a daily one stays for its next day).
  queueRetry(id: string): Promise<QueueReply>
  /** Account and expected start of a choice of the Start card (item_443). */
  queuePreview(project: string, w: StartWhen): Promise<StartPreview>
  /** Queue a background run of a backlog item (ref: its id, item_330); 409 when it is queued already. */
  queueAdd(project: string, ref: string, title: string, w: StartWhen): Promise<QueueEntry>
  /** Take an entry out of the queue; 404 once it started. */
  queueCancel(id: string): Promise<unknown>
  queueDismiss(id: string): Promise<QueueReply>
  // A manifest action of a brick section (item_237): item is the row id of a row action.
  module(brick: string, action: string, item?: string): Promise<LiveReply>
  // MR reviews (item_301, core review.go over crow-review-run): writes answer the action log line.
  review(ref: ReviewRef): Promise<Review>
  reviewStart(s: ReviewStart): Promise<LiveReply>
  reviewDecide(ref: ReviewRef, finding: string, decision: Decision, note?: string): Promise<LiveReply>
  reviewApply(ref: ReviewRef): Promise<LiveReply>
  reviewActions(ref: ReviewRef): Promise<ReviewAction[]>
  /** Run one action; the hash pins the text the owner confirmed (409 when it changed). */
  reviewAct(ref: ReviewRef, id: string, hash: string): Promise<LiveReply>
  /** The review commit before its push: files, patch, warnings and the push action (null once pushed). */
  reviewCommit(ref: ReviewRef): Promise<ReviewCommit>
}

const obj = (b: SectionBody | undefined) => (b?.data && typeof b.data === 'object' ? (b.data as Record<string, unknown>) : {})
const list = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : [])

export function dispatchOf(b: SectionBody | undefined): Dispatch {
  const d = obj(b)
  const slots = (d.slots as Dispatch['slots'] | undefined) ?? { busy: 0, max: 0 }
  return { slots, agents: list<Agent>(d.agents), finished: list<FinishedRun>(d.finished) }
}

// Sessions of one account cut by its usage limit (item_366): the last RESCUE_H hours, not
// relaunched yet, plus the live ones cdx holds on the limit. back is the latest known reset.
export interface Cut { account: string; n: number; back?: string }
const RESCUE_H = 5
export function cutsOf(sessions: SectionBody | undefined, dispatch: SectionBody | undefined, now: Date): Cut[] {
  const by = new Map<string, { ids: Set<string>; back: number }>()
  const add = (account: string, sid: string, reset: number) => {
    const c = by.get(account) ?? { ids: new Set<string>(), back: 0 }
    c.ids.add(sid)
    if (reset > now.getTime()) c.back = Math.max(c.back, reset)
    by.set(account, c)
  }
  for (const r of resumableOf(sessions)) {
    const last = Date.parse(r.last_event ?? '')
    if (r.relaunched || !(last >= now.getTime() - RESCUE_H * 3600_000)) continue
    add(r.account, r.conversation_id, (r.resets_at ?? 0) * 1000)
  }
  for (const a of dispatchOf(dispatch).agents)
    if (a.kind === 'session' && a.state === 'limit' && a.session_id) add(a.account, a.session_id, (a.reset_at ?? 0) * 1000)
  return [...by].map(([account, c]) => ({ account, n: c.ids.size, ...(c.back ? { back: new Date(c.back).toISOString() } : {}) }))
}

export const resumableOf = (b: SectionBody | undefined) => list<Resumable>(obj(b).sessions)

// Important and flagged mail, flagged first, each id once.
export function mailOf(b: SectionBody | undefined): Mail[] {
  const d = obj(b)
  const seen = new Set<string>()
  const tag = (v: unknown, flag: Mail['flag']) => list<Mail>(v).map((m) => ({ ...m, flag }))
  return [...tag(d.flagged, 'flagged'), ...tag(d.important, 'important')].filter((m) => !seen.has(m.id) && seen.add(m.id))
}

export const projectsOf = (b: SectionBody | undefined) => list<{ name: string }>(obj(b).projects).map((p) => p.name)

// Accounts a new session may use; "never" accounts are refused by core anyway.
export const accountsOf = (b: SectionBody | undefined) => list<Account>(obj(b).accounts).filter((a) => a.policy !== 'never')

// Registry entry of `crow-projects json` (the parts the hero reads).
// system groups related projects into one planet (default: the project itself); nest: false keeps it off the hero.
// scope is the registry scope (work or personal); empty or absent when the entry has none.
// nest_scope (work, personal or both) is the Nest filter scope; the registry fills it from scope when unset.
export interface RegProject { name: string; path?: string; status?: string; short?: string; system?: string; nest?: boolean; scope?: string; nest_scope?: string; kind?: string; planet?: string }

// Active registered projects, in registry order.
export const registryOf = (b: SectionBody | undefined) =>
  list<RegProject>(obj(b).projects).filter((p) => p.name && (!p.status || p.status === 'active'))
