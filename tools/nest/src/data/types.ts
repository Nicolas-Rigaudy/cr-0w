// Records from logics/specs/core_contract/schemas. Keep in step with the schemas.

export type MissionState =
  | 'preflight' | 'queued' | 'running' | 'waiting' | 'review'
  | 'publishing' | 'done' | 'failed' | 'cancelled'

export type RunCause = 'done' | 'usage_limit' | 'budget' | 'timeout' | 'error' | 'stopped' | null

export interface Run {
  run: string
  mission: string
  account: string
  version: number
  cold: boolean
  started: string
  ended: string | null
  cause: RunCause
  exit: number | null
  state?: 'running' | 'done' | 'stopped' | 'failed' | 'stuck' | 'limit' | 'budget'
  // It delivered, then crossed its budget: "over budget $5.02 of $5" (item_486).
  over_budget?: string
}

export interface Mission {
  id: string
  kind: string
  batch: string | null
  scope: 'work' | 'personal' | 'crow'
  data_class: 'work' | 'personal' | 'private'
  project: string
  goal: string
  end_state: string
  autonomy: 'ask' | 'notify' | 'auto'
  gates: Array<'plan' | 'report' | 'mockup'>
  state: MissionState
  runs: Run[]
  version: number
  validation: string | null
  file_scope: string[]
  budget: { time_min: number; budget_usd: number; resumes: number }
  branch: string | null
  worktree: string | null
  mr: string | null
  created: string
  updated: string
  // Why the tick could not start a queued mission (dispatch refused); cleared by the next move.
  held?: string
  // The last incident since the last move to queued, such as a report that did not parse (item_461).
  incident?: string
}

// Calendar event. Not in the core contract yet: fixtures only until the agenda API lands.
export interface AgendaEvent {
  id: string
  title: string
  start: string
  end: string
}

// Core sections served from the deck's bin/ scripts (item_169). data is the script's
// JSON as is; its shape belongs to the script contract (logics/specs/script_contract).
// work is core's own feed over those sections (item_202), read the same way (data/work.ts).
export const SCRIPT_SECTIONS = ['sessions', 'dispatch', 'usage', 'today', 'mrs', 'checks', 'projects', 'accounts', 'jobs', 'work', 'ready', 'reports', 'portfolio', 'children'] as const
export type SectionName = (typeof SCRIPT_SECTIONS)[number]

export interface SectionBody {
  data: unknown
  // The section's brick is off in crow.yaml: Nest did not ask core for it.
  off?: boolean
  // The last run failed (or none ran yet): data is the last good body, error says why.
  stale: boolean
  error?: string
  // When data last changed; null before the first good run.
  updated_at: string | null
}

// crow-today json, the part Nest reads.
export interface TodayEvent {
  start: string
  end: string
  subject: string
  all_day: boolean
}

export type InboxVerb =
  | 'go' | 'dig' | 'no' | 'ok' | 'msg' | 'abandon' | 'pick' | 'change' | 'approve' | 'answer' | 'reject'

// One question of a mission version, with its options (core contract Question).
export interface GateChoice { id: string; label: string; note?: string; preview?: string }
// multi and other come from a crow ask (item_349): pick several, answer with own words.
export interface GateQuestion { id: string; text: string; blocking: boolean; choices?: GateChoice[]; default?: string; recommended?: string; multi?: boolean; other?: boolean; answer?: GateAnswer; state?: 'open' | 'answered' | 'dropped'
  // A crow ask's full title and context summary (item_469): the row text is clipped.
  title?: string; summary?: string
  // The recommendation text of an AFK decision (item_549).
  recommend?: string }
// The answer a crow ask got (core mission.AskAnswer, item_381): picks are choice ids.
export interface GateAnswer { picks: string[]; notes?: string[]; other?: string; note?: string; at?: string; surface?: string; delivery?: string }
// A card answer to a crow ask (core mission.AskCards): option numbers with notes.
export interface AskCards { picks: Array<{ option: number; note?: string }>; other: string; note: string }

export interface InboxItem {
  id: string
  mission: string
  kind: string
  project: string
  type: 'choice' | 'approval' | 'review' | 'fyi' | 'needs-input' | 'followup'
  // ask: a crow ask from any session (item_348), id "ask/<ask id>", no mission.
  // signal: a background run's blocked, question or warning line (item_336), id "signal:<run>:<n>".
  // followup: a waiting item of crow-pending (item_238), id "followup:<source>:<id>", no verb.
  source: 'plan' | 'report' | 'mockup' | 'questions' | 'ask' | 'afk' | 'signal' | 'followup' | 'approval'
  version: number
  file: string
  ask: string
  verbs: InboxVerb[]
  blocking: boolean
  artifacts: string[]
  state: 'open' | 'answered' | 'dropped'
  created: string
  answered: string | null
  // The first decision of a crow-compare spec among the artifacts (item_211).
  compare?: Compare
  // Set on a followup row: who it waits on, the due date, the source line.
  followup?: Followup
  // Set on a work approval row (item_175), id "approval/<id>".
  approval?: Approval
  // Set on an ask row (item_470): the asking session, matched to a live agent by
  // account and launcher pid for the hot or cold mark.
  session?: { account: string; pid: number }
}

// The exact text the owner approves: hash names it in the answer, until ends the wait.
export interface Approval {
  action: 'push' | 'mr' | 'mail' | 'teams'
  target: string
  text: string
  hash: string
  diff_ref?: string
  command?: string
  cwd?: string
  until: string
}

export interface Followup {
  who: string
  expected: string | null
  due: string | null
  overdue_days: number | null
  since: string
  origin: string
  answer: string
  // The whole ask, what the owner does then, and whether Settled can tick the source line.
  // Absent from an older core.
  text?: string
  next?: string
  settle?: boolean
}

export interface Compare {
  question: string
  recommend: string
  rows: string[]
  options: Array<{ label: string; note: string; images: Array<string | null> }>
}
