import type { Snapshot } from './feed'
import { deskTag, type TagTone } from './deskPanes'
import { mailOf, type Mail } from './live'
import type { AskCards, GateChoice, GateQuestion, InboxItem } from './types'
import { workOf, type WorkItem } from './work'

// The Inbox "To answer" list (item_204, owner 2026-11-16 second review): only what the
// owner reads or answers. A question is a crow inbox question (`ask`, from a mission) or a
// live session or run waiting on a prompt (`prompt`); mail is flagged or important mail.
// Failed runs and red-pipeline MRs stay on Desk.
export type AnswerRow =
  | { key: string; kind: 'ask'; at: string; item: InboxItem }
  | { key: string; kind: 'prompt'; at?: string; item: WorkItem }
  | { key: string; kind: 'mail'; at?: undefined; item: Mail }

// Run signals live on their run (Desk, Ops), never in the Inbox (item_457).
export const isSignal = (r: InboxItem) => r.source === 'signal'
// Follow-ups wait on someone else (item_238): Waiting on others, never To answer.
export const isFollowup = (r: InboxItem) => r.source === 'followup'
export const isAsk = (r: InboxItem) => r.state === 'open' && r.type !== 'fyi' && !isSignal(r) && !isFollowup(r)
export const isFyi = (r: InboxItem) => r.state === 'open' && r.type === 'fyi' && !isSignal(r) && !isFollowup(r)
// Open follow-ups in core order: most overdue first.
export const waitingOn = (inbox: InboxItem[]) => inbox.filter((r) => isFollowup(r) && r.state === 'open')

// When a follow-up is due, in words: "3 days late", "due 2026-12-20", or "since 2026-12-02".
export function followupWhen(r: InboxItem): string {
  const f = r.followup
  if (!f) return ''
  if (f.overdue_days && f.overdue_days > 0) return `${f.overdue_days} day${f.overdue_days === 1 ? '' : 's'} late`
  if (f.due) return `due ${f.due}`
  return f.since ? `since ${f.since}` : ''
}
// Whole days since the item was written, or null when the date is unreadable.
export function followupAge(r: InboxItem, now: Date): number | null {
  const at = Date.parse(`${r.followup?.since}T00:00:00`)
  return isNaN(at) ? null : Math.max(0, Math.floor((now.getTime() - at) / 86400000))
}
// What CR-0W is asked when the owner is not sure an item still waits. It reads and reports only.
export const checkPrompt = (r: InboxItem) =>
  `Does this still wait? "${r.followup?.who ? `${r.followup.who}: ` : ''}${r.followup?.text || r.ask}" (${[r.project, r.followup?.origin].filter(Boolean).join(', ')}). `
  + 'Check mail, Teams, Jira, the forge and Logics, then tell me what you found and if I can settle it. Change nothing.'
export const followupTag = (r: InboxItem): { tag: string; tone: TagTone } =>
  ({ tag: 'WAIT', tone: (r.followup?.overdue_days ?? 0) > 0 ? 'n' : 'q' })
// A session or run waiting on a prompt or choice. MRs waiting on a review stay on Desk
// and MRs. A mission joins only through its inbox question (an ask); a mission waiting
// on the owner without one (a review, say) stays on Desk.
// A run that waits only on a push is acted on from Desk (Push, Keep local), not answered here.
// A run that waits on a landing or an MR stays here: its Open selects the run in Desk (item_499).
export const isPrompt = (w: WorkItem) => w.state === 'needs' && (w.kind === 'session' || w.kind === 'run') && !w.push

const valid = (iso: string | undefined) => !!iso && !isNaN(Date.parse(iso))
// Oldest first; rows with no time (mail) go last in source order.
const byWait = (a: { at?: string }, b: { at?: string }) => {
  const x = valid(a.at) ? Date.parse(a.at!) : Infinity
  const y = valid(b.at) ? Date.parse(b.at!) : Infinity
  return x === y ? 0 : x < y ? -1 : 1
}

// When a work item started waiting: now minus wait_s, else its since.
function waitFrom(w: WorkItem, now?: Date): string | undefined {
  if (now && w.wait_s != null) return new Date(now.getTime() - w.wait_s * 1000).toISOString()
  return w.since
}

// Questions and mail by how long they wait.
export function toAnswer(inbox: InboxItem[], work: WorkItem[] | null, mail: Mail[], now?: Date): AnswerRow[] {
  const asks: AnswerRow[] = inbox.filter(isAsk).map((r) => ({ key: `q:${r.id}`, kind: 'ask' as const, at: r.created, item: r }))
  const prompts: AnswerRow[] = (work ?? []).filter(isPrompt)
    .map((w) => ({ key: `w:${w.id}`, kind: 'prompt' as const, at: waitFrom(w, now), item: w }))
  const mails: AnswerRow[] = mail.map((m) => ({ key: `m:${m.id}`, kind: 'mail' as const, item: m }))
  return [...asks, ...prompts, ...mails].sort(byWait)
}

export const answerOf = (s: Snapshot) => toAnswer(s.inbox, workOf(s.sections.work), mailOf(s.sections.today), s.now)

// Inbox kinds (item_223, board 223-B): the kind rail on the laptop and the chips on the phone.
// Follow-ups wait on someone else and never count in the badge.
export type InboxKind = 'decision' | 'review' | 'approval' | 'ask' | 'mail' | 'followup'
export const KINDS: Array<[InboxKind, string]> = [
  ['decision', 'Decisions'], ['review', 'Reviews'], ['approval', 'Approvals'], ['ask', 'Asks'], ['mail', 'Mail'], ['followup', 'Follow-ups'],
]
export const KIND_WORD: Record<InboxKind, string> = {
  decision: 'decision', review: 'review', approval: 'approval', ask: 'ask', mail: 'mail', followup: 'follow-up',
}

const IMAGE = /\.(png|jpe?g|webp|gif|svg)$/i
export const images = (r: InboxItem) => r.artifacts.filter((a) => IMAGE.test(a))
// A review with images is a design review (item_211); without, a doc review.
export const isDesign = (r: InboxItem) => r.source === 'mockup' || ((r.type === 'review' || r.type === 'choice') && images(r).length > 1)

// The options and scenarios of a design review (item_211, board 211-B). A crow-compare spec
// (`compare`, read by core) gives the option labels, notes and scenario rows. Without one, a
// one-letter token in the file name is the option, the words after it the scenario
// (`boot-A-dark-room.png`); files without a letter become options A, B, C in order.
export type Design = {
  letters: string[]
  scenarios: string[]
  label: (letter: string) => string | undefined
  note: (letter: string) => string | undefined
  recommend?: string
  file: (letter: string, scenario: string) => string | undefined
  // The ask choice id of a letter (item_350): set on an ask's boards, answered with cards.
  choice?: (letter: string) => string | undefined
  // Choices without an image (item_487): plain options beside the boards, by pick id.
  extra?: GateChoice[]
}
const LETTER = (n: number) => String.fromCharCode(65 + n)
export function designOf(r: InboxItem): Design {
  const c = r.compare
  if (c?.options.length) {
    const at = (l: string) => c.options[l.charCodeAt(0) - 65]
    const rec = c.options.findIndex((o) => o.label === c.recommend)
    return {
      letters: c.options.map((_, n) => LETTER(n)),
      scenarios: c.rows,
      label: (l) => at(l)?.label,
      note: (l) => at(l)?.note || undefined,
      recommend: rec >= 0 ? LETTER(rec) : undefined,
      file: (l, s) => {
        const imgs = at(l)?.images ?? []
        return imgs[c.rows.indexOf(s)] ?? imgs.find((x) => x) ?? undefined
      },
    }
  }
  const files = images(r).map((path, n) => {
    const words = (path.split('/').pop() ?? path).replace(IMAGE, '').split(/[-_ .]+/).filter(Boolean)
    const at = words.findIndex((w) => /^[A-Z]$/.test(w))
    if (at < 0) return { path, letter: LETTER(n), scenario: '' }
    const after = words.slice(at + 1)
    return { path, letter: words[at], scenario: (after.length ? after : words.slice(0, at)).join(' ') }
  })
  const uniq = (xs: string[]) => [...new Set(xs)]
  return {
    letters: uniq(files.map((f) => f.letter)),
    scenarios: uniq(files.map((f) => f.scenario)),
    label: () => undefined,
    note: () => undefined,
    file: (letter, scenario) => (files.find((f) => f.letter === letter && f.scenario === scenario) ?? files.find((f) => f.letter === letter))?.path,
  }
}

// A crow ask with two or more images (item_350): image n is option n, shown on the flip
// stage one at a time. Labels, notes and the recommended option come from the ask.
// With fewer options than images the images are figures of one plan, not options. An ask that
// loaded with no option at all attaches screenshots (item_463): figures, answered in words.
// Until its question loads (or when it fails to), an ask with images keeps the board stage.
export const isAskBoards = (r: InboxItem, choices: number, loaded: boolean) =>
  r.source === 'ask' && images(r).length > 1 && (choices === 0 ? !loaded : choices >= images(r).length)
export const isAskFigures = (r: InboxItem, choices: number, loaded: boolean) =>
  r.source === 'ask' && images(r).length > 1 && (choices === 0 ? loaded : choices < images(r).length)
export function askDesignOf(r: InboxItem, choices: GateChoice[], recommended?: string): Design {
  const files = images(r)
  const at = (l: string) => l.charCodeAt(0) - 65
  const rec = choices.findIndex((c) => c.id === recommended)
  return {
    letters: Array.from({ length: choices.length || files.length }, (_, n) => LETTER(n)),
    scenarios: [''],
    label: (l) => choices[at(l)]?.label,
    note: (l) => choices[at(l)]?.note || undefined,
    recommend: rec >= 0 ? LETTER(rec) : undefined,
    file: (l) => files[at(l)],
    choice: (l) => choices[at(l)]?.id,
  }
}

// A mission question whose choices carry a `preview` image (item_487) shows on the boards
// of a crow ask. The board pick works on option numbers: choices with a preview come first
// (boards A, B, C), the others follow as plain options. `real` maps a pick id back.
export const hasPreviews = (q: GateQuestion | undefined): q is GateQuestion => !!q?.choices?.some((c) => c.preview)
export interface PreviewBoards { design: Design; choices: GateChoice[]; real: (id: string) => GateChoice | undefined }
export function previewBoardsOf(q: GateQuestion): PreviewBoards {
  const all = q.choices ?? []
  const order = [...all.filter((c) => c.preview), ...all.filter((c) => !c.preview)]
  const boards = order.filter((c) => c.preview)
  // A label that repeats its board letter ("A. Stage columns") drops it: the stage shows the letter.
  const strip = (c: GateChoice, n: number) => c.label.replace(new RegExp(`^${LETTER(n)}[.):]\\s+`, 'i'), '')
  const choices = order.map((c, n) => ({ id: String(n + 1), label: n < boards.length ? strip(c, n) : c.label, ...(c.note ? { note: c.note } : {}) }))
  const at = (l: string) => l.charCodeAt(0) - 65
  const rec = boards.findIndex((c) => c.id === q.recommended)
  return {
    design: {
      letters: boards.map((_, n) => LETTER(n)),
      scenarios: [''],
      label: (l) => choices[at(l)]?.label,
      note: (l) => boards[at(l)]?.note || undefined,
      recommend: rec >= 0 ? LETTER(rec) : undefined,
      file: (l) => boards[at(l)]?.preview,
      choice: (l) => choices[at(l)]?.id,
      extra: choices.slice(boards.length),
    },
    choices,
    real: (id) => order[Number(id) - 1],
  }
}

// The mission answer of a board pick (item_487), in the shape core records as "q1: <text>":
// "pick: b", then each board comment as "b: comment", Other, the general note.
export function previewAnswer(c: AskCards, real: PreviewBoards['real']): string {
  const id = (o: number) => real(String(o))?.id ?? String(o)
  return [
    c.picks.length ? `pick: ${c.picks.map((p) => id(p.option)).join(', ')}` : '',
    ...c.picks.flatMap((p) => (p.note ? [`${id(p.option)}: ${p.note}`] : [])),
    c.other ? `other: ${c.other}` : '',
    c.note,
  ].filter(Boolean).join('. ')
}

export function kindOfItem(r: InboxItem): InboxKind {
  if (isDesign(r) || r.type === 'review') return 'review'
  if (r.type === 'approval') return 'approval'
  if (r.type === 'choice') return 'decision'
  return 'ask'
}

export function kindOf(r: AnswerRow): InboxKind {
  if (r.kind === 'mail') return 'mail'
  if (r.kind === 'prompt') return 'ask'
  return kindOfItem(r.item)
}

// What the row is, in words: "design review", "doc review", or the kind.
export function kindWord(r: AnswerRow): string {
  const k = kindOf(r)
  if (k !== 'review' || r.kind !== 'ask') return KIND_WORD[k]
  return isDesign(r.item) ? 'design review' : 'doc review'
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
// Done today: rows answered or hidden since midnight, newest first.
export function doneToday(inbox: InboxItem[], now: Date): InboxItem[] {
  return inbox
    .filter((r) => r.state !== 'open' && r.type !== 'fyi' && valid(r.answered ?? undefined) && sameDay(new Date(r.answered!), now))
    .sort((a, b) => b.answered!.localeCompare(a.answered!))
}

// Inbox tab badge (owner 2026-11-16): the number of rows in "To answer", so the badge
// and the list always agree.
// Text tag of an Inbox row (design-system C-01, board inbox): four caps letters and a state
// tone. Reviews are t (accent), the rest wait on the owner (n, amber). A waiting session
// names its tool (BASH), as on the Desk.
export function inboxTag(r: AnswerRow): { tag: string; tone: TagTone } {
  if (r.kind === 'mail') return { tag: 'MAIL', tone: 'n' }
  if (r.kind === 'prompt') return deskTag(r.item)
  switch (kindOfItem(r.item)) {
    case 'review': return { tag: isDesign(r.item) ? 'REVW' : 'DOC', tone: 't' }
    case 'decision': return { tag: 'PICK', tone: 'n' }
    case 'approval': return { tag: 'APPR', tone: 'n' }
    default: return { tag: 'ASK', tone: 'n' }
  }
}

// The documents a row asks the owner to read (item_354): its own Markdown or PDF file
// (path absent), then its Markdown and PDF artifacts. Two or more images go to the design
// review; a lone image (a slide, a render) reads here as a picture (item_352). The file of an
// AFK decision is the log its answer goes to, never a document (item_549).
export interface RowDoc { path?: string; name: string; pdf: boolean; img?: boolean }
const DOC = /\.(md|markdown|pdf)$/i
export function docsOf(r: InboxItem): RowDoc[] {
  const doc = (f: string, path?: string): RowDoc => ({ path, name: f.split('/').pop() ?? f, pdf: /\.pdf$/i.test(f) })
  return [
    ...(DOC.test(r.file) && r.source !== 'afk' ? [doc(r.file)] : []),
    ...r.artifacts.filter((a) => DOC.test(a) && a !== r.file).map((a) => doc(a, a)),
    ...(images(r).length === 1 ? images(r).map((a) => ({ ...doc(a, a), img: true })) : []),
  ]
}

// The reading text of a version file: its crow block is machine data, not prose.
export function readingText(md: string): string {
  return md.replace(/^```crow\n[\s\S]*?^```\n?/m, '').replace(/\n{3,}/g, '\n\n')
}
