import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError } from '../data/api'
import { answerOf, askDesignOf, designOf, hasPreviews, previewAnswer, previewBoardsOf, docsOf, checkPrompt, doneToday, followupAge, followupTag, followupWhen, readingText, waitingOn, type RowDoc, inboxTag, isAskBoards, isAskFigures, images, isDesign, kindOf, kindWord, KINDS, type AnswerRow, type InboxKind } from '../data/inbox'
import { askAgent, cacheLine } from '../data/cacheView'
import { dispatchOf, type Agent, type AskAnswer, type LiveReply, type Mail, type MailThread } from '../data/live'
import { fixPrompt, landText, mrPrompt } from '../data/landing'
import { promptOf, useMarkAnswered } from '../data/answered'
import { orderOf, shownRow, strayClick } from '../data/nextUp'
import { agentOf } from '../data/deskPanes'
import { agentName, PromptAnswer } from '../ui/PromptAnswer'
import { initials, linkParts, parseMail, type MailBlock } from '../ui/mailText'
import type { GateChoice, GateQuestion, InboxItem, InboxVerb, Mission } from '../data/types'
import { useButler } from '../data/useButler'
import { useSource, type Snapshot } from '../data/useData'
import type { WorkItem } from '../data/work'
import { time, title } from '../format'
import { Link, navigate } from '../router'
import { Markdown } from './Reports'
import { blocksOf, composeAnswer, docVerbs, HEAD, isHeading, ordered, quoteOf, type DocAction, type DocComment } from '../data/docComments'
import { useDocComments, type DocComments } from '../ui/useDocComments'
import { ApprovalActs, ApprovalText, useSeen } from '../ui/Approval'
import { answerable, answerId, isAfk, isApproval, isAsk, pickLead, REJECT, shownNext, useAnswer, verbLabel, type Shown } from '../ui/answer'
import { useAction } from '../data/useAction'
import { cancelQuestion } from '../ui/missionSheets'
import { cardsOf, ready, reviewRows, summaryOf, toggle, toggleOther, useCards, type CardState } from '../ui/askCards'
import { Sep } from '../ui/Sep'
import { Sheet, type Confirm } from '../ui/Sheet'
import { useTheme } from '../ui/theme'
import { useMedia } from '../ui/useMedia'
import { useBoardPick } from '../ui/boardPick'
import { ImageViewer } from '../ui/ImageViewer'
import { usePlanAnswers, VALIDATING } from '../ui/planAnswers'
import { BoardStage, GStage, Stage } from './InboxBoards'
import { TAG_ICON } from '../ui/WorkList'

// Inbox (item_223 and item_191, board 223-B approved 2026-11-25): everything that waits on
// the owner, by kind. Laptop: kind rail with the Reports log, list, reading pane. Fold and
// phone: kind chips over the list. On the phone a row opens a sheet; swiping it left or
// right moves to the next or previous row. FYI reports live in the read-only Reports log.
const LAPTOP = '(min-width: 1100px)'
const INNER = '(min-width: 600px)'
const short = (id: string) => id.replace(/^\d{8}-/, '')
const valid = (iso?: string | null) => !!iso && !isNaN(Date.parse(iso))
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

type Filter = 'all' | InboxKind

// ---- kind icons (board 223-B) ----
const ICON: Record<InboxKind | 'design' | 'doc' | 'done', ReactNode> = {
  decision: <><circle cx="11" cy="4.5" r="2" /><circle cx="5" cy="17.5" r="2" /><circle cx="17" cy="17.5" r="2" /><path d="M11 6.5v4l-6 5M11 10.5l6 5" /></>,
  review: <><rect x="3" y="4" width="7" height="14" rx="1.5" /><rect x="12" y="4" width="7" height="14" rx="1.5" /></>,
  design: <><rect x="3" y="4" width="7" height="14" rx="1.5" /><rect x="12" y="4" width="7" height="14" rx="1.5" /></>,
  doc: <><path d="M5.5 2.5h7l4 4v13h-11z" /><path d="M12.5 2.5v4h4M8 11h6M8 14h6M8 17h3.5" /></>,
  approval: <path d="m5 11.5 4 4 8-9" />,
  done: <path d="m5 11.5 4 4 8-9" />,
  ask: TAG_ICON.question,
  mail: TAG_ICON.mail,
  followup: <><circle cx="11" cy="11" r="8.5" /><path d="M11 6.5V11l3 2" /></>,
}
function Icon({ k }: { k: keyof typeof ICON }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">{ICON[k]}</svg>
  )
}
const iconOf = (r: AnswerRow): keyof typeof ICON => {
  const k = kindOf(r)
  if (k === 'review') return kindWord(r) === 'design review' ? 'design' : 'doc'
  return k
}

// Where a waiting work item opens: its mission, the MRs, or the Desk for live work. A finished
// run opens on itself in Desk, with its report and its action (item_499).
export function workHref(w: WorkItem) {
  if (w.kind === 'mission') return `/missions/${encodeURIComponent(w.source.ref)}`
  if (w.kind === 'mr') return '/mrs'
  if (w.kind === 'run') return `/desk?unit=${encodeURIComponent(w.id)}`
  if (w.mission) return `/missions/${encodeURIComponent(w.mission)}`
  return '/desk'
}

// Row text: title and clock time over kind · source · status (board 223-B).
interface Line { title: string; sub: string[]; at?: string }
function lineOf(r: AnswerRow, missions: Mission[]): Line {
  const at = valid(r.at) ? time(r.at!) : undefined
  const k = kindWord(r)
  if (r.kind === 'prompt') {
    const w = r.item
    return { title: w.title, sub: [k, w.kind, w.project, ...(w.why ? [w.why] : [])], at }
  }
  if (r.kind === 'mail') {
    const m = r.item
    return { title: m.subject, sub: [k, m.from ?? 'Outlook', m.flag ?? 'flagged'] }
  }
  const q = r.item
  if (isAsk(q) || isAfk(q)) return { title: q.ask, sub: [k, isAfk(q) ? 'AFK decision' : 'crow ask', ...(q.project ? [q.project] : [])], at }
  if (isApproval(q)) return { title: q.ask, sub: [k, ...(q.project ? [q.project] : [])], at }
  const m = missions.find((x) => x.id === q.mission)
  return { title: q.ask, sub: [k, m ? title(m) : short(q.mission), q.project], at }
}

// The options of a row: the question it asks, else the first question of its version
// that has choices.
function optionsOf(qs: GateQuestion[], r: InboxItem): { q?: GateQuestion; choices: GateChoice[] } {
  const qid = r.source === 'questions' ? r.id.slice(r.id.lastIndexOf('/') + 1) : undefined
  const q = qid ? qs.find((x) => x.id === qid) : qs.find((x) => x.choices?.length)
  return { q, choices: q?.choices ?? [] }
}
// A pick answers the row with its own pick verb, else the verb that resumes the asker.
const pickVerb = (verbs: InboxVerb[]): InboxVerb | undefined =>
  (['pick', 'answer', 'msg', 'go', 'ok', 'approve'] as InboxVerb[]).find((v) => verbs.includes(v))
// A design review answers with the letter and, from a compare spec, the option label.
const leadOf = (i: I, r: InboxItem, c: GateChoice) => pickLead(r, i.opts.q?.id, c.id, i.design?.label(c.id) ? c.label : undefined)

// A screenshot question (item_463) is answered in words: Answer waits for text.
const ANSWER_HINT = 'Your answer'
const answerOff = (i: { shots: boolean; a: { text: string } }, v: InboxVerb) => i.shots && v === 'answer' && !i.a.text.trim()
// Questions already read, by row key: a revisit shows them at once, and a test can seed them.
// Loaded tells an ask with no option (screenshots, item_463) from one still loading.
const QS_SEEN = new Map<string, GateQuestion[]>()
// An AFK row that takes another question under the same id reads again (item_549).
export const questionsKey = (r: InboxItem) => isAfk(r) ? `${r.id} ${r.ask}` : isAsk(r) ? r.id : `${r.mission}/v${r.version}`
export const seedQuestions = (key: string, list: GateQuestion[]) => { QS_SEEN.set(key, list) }
function useQuestions(r: InboxItem | undefined, again: number): { list: GateQuestion[]; loaded: boolean } {
  const src = useSource()
  const [qs, setQs] = useState<{ key: string; list: GateQuestion[]; ok: boolean; again: number }>({ key: '', list: [], ok: false, again })
  const key = r ? questionsKey(r) : ''
  useEffect(() => {
    if (!r || isApproval(r) || (key === qs.key && again === qs.again)) return
    // A crow ask carries its one question; a mission row reads its version's questions.
    const load = isAfk(r) ? src.decisionQuestion?.(r.id).then((q) => (q ? [q] : []))
      : isAsk(r)
      ? src.askQuestion?.(r.id.slice(r.id.indexOf('/') + 1)).then((q) => (q ? [q] : []))
      : src.questions?.(r.mission, r.version)
    if (!load) return
    let live = true
    load.then((list) => { QS_SEEN.set(key, list); if (live) setQs({ key, list, ok: true, again }) }, () => { if (live) setQs({ key, list: [], ok: false, again }) })
    return () => { live = false }
  }, [key, again]) // eslint-disable-line react-hooks/exhaustive-deps
  if (qs.key === key) return { list: qs.list, loaded: qs.ok }
  const seen = QS_SEEN.get(key)
  return seen ? { list: seen, loaded: true } : { list: [], loaded: false }
}

// Mail in the Inbox (item_224): the thread, newest first, and a reply draft kept per mail
// while the screen is open. Save draft writes it to Outlook Drafts; nothing is sent.
function useMail(m: Mail | undefined) {
  const act = useSource().actions
  const id = m?.id ?? ''
  const [thread, setThread] = useState<{ id: string; t?: MailThread; error?: string }>({ id: '' })
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ id: string; ok: boolean; text: string } | null>(null)
  useEffect(() => {
    if (!id || thread.id === id) return
    let live = true
    setThread({ id })
    act.mailThread(id).then((t) => { if (live) setThread({ id, t }) },
      (e: unknown) => { if (live) setThread({ id, error: e instanceof Error ? e.message : String(e) }) })
    return () => { live = false }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const text = texts[id] ?? ''
  const save = async () => {
    if (!id || !text.trim() || busy) return
    setBusy(true)
    setNote(null)
    try {
      const r = await act.mailDraft(id, text, all)
      setNote({ id, ok: true, text: r.message ?? 'Draft saved in Outlook Drafts. Nothing was sent.' })
    } catch (e) {
      setNote({ id, ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }
  return {
    thread: thread.id === id ? thread.t : undefined, error: thread.id === id ? thread.error : undefined,
    text, setText: (t: string) => setTexts((x) => ({ ...x, [id]: t })), all, setAll, busy, save,
    note: note?.id === id ? note : null,
  }
}
export type MailState = ReturnType<typeof useMail>

function useInbox(raw: Snapshot, refresh: () => Promise<void>) {
  // Every action patches the page at the click (item_377): its row leaves while pending.
  const ua = useAction(raw, refresh)
  const snap = ua.view
  const { inbox, missions } = snap
  const read = useSeen()
  const act = useSource().actions
  const [filter, setFilter] = useState<Filter>('all')
  const [sheet, setSheet] = useState<Confirm | null>(null)
  // A waiting session's prompt is answered in place (item_358). Its row leaves as soon as
  // the answer is accepted, before core drops the prompt.
  const { agents } = dispatchOf(snap.sections.dispatch)
  const live = (r: AnswerRow | undefined) => (r?.kind === 'prompt' ? agentOf(r.item, agents) : undefined)
  const mark = useMarkAnswered()
  // A session row leaves once answered here (marked) or once its session no longer waits.
  const gone = (r: AnswerRow) => r.kind === 'ask' ? ua.pending(answerId(r.item.id)) : r.kind === 'mail' ? ua.pending(mailId(r.item.id)) : r.kind === 'prompt' && !!live(r) && ua.pending(promptId(live(r)!.pid))
  const rows = answerOf(snap).filter((r) => { if (gone(r)) return false; const ag = live(r); return !ag || ag.state === 'waiting' && (!ag.prompt || !!promptOf(ag)) })
  // `?item=<inbox id>` opens that row (a link from a notification or a report); a row key
  // such as `w:session:<pid>` opens a waiting prompt.
  const [linked] = useState(() => {
    const id = new URLSearchParams(globalThis.location?.search ?? '').get('item')
    if (!id) return undefined
    // An answered crow ask opens read only (item_381).
    const ans = doneToday(inbox, snap.now).find((r) => r.id === id && opensDone(r))
    return rows.find((r) => r.key === id || (r.kind === 'ask' && r.item.id === id))?.key ?? (ans && `q:${ans.id}`)
  })
  // A follow-up opens beside the questions, never in their walk: `held` is its row id.
  const [held, setHeld] = useState<string | undefined>(() => {
    const id = new URLSearchParams(globalThis.location?.search ?? '').get('item')
    return waitingOn(inbox).find((r) => r.id === id)?.id
  })
  const [open, setOpen] = useState(!!linked || !!held)
  // The option in view, kept with its row: the next row never inherits it.
  const [choice, setChoiceRaw] = useState<{ key?: string; id: string } | undefined>()
  const shown = filter === 'all' ? rows : rows.filter((r) => kindOf(r) === filter)
  const done = filter === 'all' ? doneToday(inbox, snap.now) : []
  // An answered crow ask stays readable (item_381): its done row opens it, read only.
  // So does a mission question answered on its boards (item_487).
  const decided: AnswerRow[] = done.filter(opensDone).map((r) => ({ key: `q:${r.id}`, kind: 'ask', at: r.answered!, item: r }))
  // Follow-ups wait on someone else (item_238): their own list, most overdue first.
  const waiting = waitingOn(inbox).filter((r) => !ua.pending(answerId(r.id)))
  const count = (k: InboxKind) => k === 'followup' ? waiting.length : rows.filter((r) => kindOf(r) === k).length
  const [sel, setSelRaw] = useState<string | undefined>(linked ?? shown[0]?.key)
  // A done row shows only when it was opened as one: an ask answered here gives way to the next.
  const [past, setPast] = useState(!!linked && !rows.some((r) => r.key === linked))
  const order = useRef<string[]>([])
  order.current = orderOf(order.current, rows, sel)
  const picked = (past ? decided.find((r) => r.key === sel) : undefined)
    ?? (rows.some((r) => r.key === sel) && !shown.some((r) => r.key === sel) ? shown[0] : shownRow(shown, order.current, sel))
  const seen = useRef({ rows, key: picked?.key, first: picked?.key })
  seen.current.rows = rows
  seen.current.key = picked?.key
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const c = seen.current
      if (e.detail <= 1) c.first = c.rows.some((r) => r.key === c.key) ? c.key : undefined
      else if (strayClick(e.detail, c.first, c.rows)) { e.stopImmediatePropagation(); e.preventDefault() }
    }
    window.addEventListener('click', click, true)
    return () => window.removeEventListener('click', click, true)
  }, [])
  const q = picked?.kind === 'ask' ? picked.item : undefined
  // A refused AFK answer or hide reads the question again, and the reader says when the list
  // moved another question under the open row (item_549).
  const [again, setAgain] = useState(0)
  const [shownAs, setShownAs] = useState<Shown>({ swapped: false })
  const nowAs = shownNext(shownAs, q)
  if (nowAs !== shownAs) setShownAs(nowAs)
  const { list: qs, loaded } = useQuestions(q, again)
  // A design review offers its option letters (item_211); other rows their version questions.
  // A mission question with choice previews (item_487) answers on the boards of a crow ask.
  const asked = q?.source === 'questions' ? optionsOf(qs, q).q : undefined
  const prev = hasPreviews(asked) ? previewBoardsOf(asked) : undefined
  const plain = q && !prev && isDesign(q) ? designOf(q) : undefined
  // A plan, report or mockup version shows every question of its version, each answered in
  // place (item_423). A questions row keeps its one question.
  const plan = usePlanAnswers(q && !plain && !isAsk(q) && !isAfk(q) && q.source !== 'questions' && qs.length ? q.id : undefined, qs)
  const planMode = !!q && plan.qs.length > 0 && !plain && !isAsk(q) && !isAfk(q) && q.source !== 'questions'
  const opts: { q?: GateQuestion; choices: GateChoice[] } = prev ? { q: asked, choices: prev.choices }
    : plain ? { choices: plain.letters.map((l) => ({ id: l, label: plain.label(l) ?? `Option ${l}` })) }
    : q && !planMode ? optionsOf(qs, q) : { choices: [] }
  // A crow ask with images shows them on the same stage (item_350), answered with its cards.
  const design = prev?.design ?? plain ?? (q && isAsk(q) && isAskBoards(q, opts.choices.length, loaded) ? askDesignOf(q, opts.choices, opts.q?.recommended) : undefined)
  const afkText = q && isAfk(q) ? opts.q?.text ?? q.ask : undefined
  const reread = () => setAgain((n) => n + 1)
  const a = useAnswer(q, inbox, missions, refresh, ua, afkText, reread)
  // A choice belongs to the question it was made on.
  const choiceKey = afkText === undefined ? picked?.key : `${picked?.key} ${afkText}`
  const setChoice = (id: string) => setChoiceRaw({ key: choiceKey, id })
  // A board ask (item_392): select a card, comment per board, Approve. Once sent
  // the row leaves and the reader moves to the next one; Done today keeps the decision.
  const boards = !!q && !!design && !plain
  const pick = useBoardPick(boards ? q!.id : undefined, opts.choices, async (c) => {
    try {
      // A mission question keeps its answer path: "q1: pick: b. b: comment" (item_487).
      if (prev) {
        const item = a.item, m = a.mission
        if (!item || !m) throw new Error('This question is no longer open.')
        await act.missionAnswer(m.id, item.id, pickVerb(item.verbs) ?? 'answer', previewAnswer(c, prev.real), m.version)
      } else await act.askAnswer(q!.id.slice(q!.id.indexOf('/') + 1), c)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) void refresh()
      throw e
    }
    void ua.run(answerId(q!.id), async () => {}, { until: closed(q!.id) })
  })
  const chosen = opts.choices.find((c) => choice?.key === choiceKey && c.id === choice?.id) ?? opts.choices.find((c) => c.id === (opts.q?.recommended ?? design?.recommend)) ?? opts.choices[0]
  // A crow ask with options answers with cards (item_349, option A): nothing preselected,
  // a note per pick, Other, a general note, then a review sheet.
  const cardMode = !!q && isAsk(q) && !design && opts.choices.length > 0
  const cards = useCards(cardMode ? q!.id : undefined)
  const answer = cardsOf(cards.v, opts.choices)
  // A doc on a row without options reads with paragraph and page comments (item_351, option A):
  // Approve, Ask for changes or Reject send them numbered, each with its quote.
  const docs = q && !isAfk(q) && !design && !cardMode && !planMode && opts.choices.length === 0 ? docsOf(q) : []
  // Screenshots on a question (item_463) are answered in words, not approved like a report.
  const shots = !!q && isAsk(q) && isAskFigures(q, opts.choices.length, loaded)
  const docMode = docs.length > 0 && !shots && answerable(a.item, a.mission)
  const docRoute = docs.every((d) => d.img) ? 'The note goes with the answer.' : 'Comments go with the quoted paragraph.'
  const cm = useDocComments(docMode ? q!.id : undefined)
  const docSend = async (k: DocAction) => {
    const v = a.item && docVerbs(a.item)[k]
    if (!v) return
    if (await a.send(v, undefined, composeAnswer(HEAD[k], cm.list, docs.map((d) => d.name), a.text))) cm.reset()
  }
  const review = () => {
    const r = a.item
    if (!r || !isAsk(r) || !ready(answer)) return
    const c = answer
    setSheet({
      title: 'Your answer', lead: opts.q?.text ?? r.ask,
      target: reviewRows(c, opts.choices),
      note: 'Goes to the asking session, kept for crow ask wait if it closed. Logged with surface nest.', ok: 'Send answer',
      run: async () => {
        void ua.run(answerId(r.id), () => act.askAnswer(r.id.slice(r.id.indexOf('/') + 1), c), { until: closed(r.id), done: cards.reset })
      },
    })
  }
  // Settling one brings the next one; a refused one comes back in view with its error.
  const holds = waiting.map((r) => ({ key: r.id, r }))
  const holdOrder = useRef<string[]>([])
  holdOrder.current = orderOf(holdOrder.current, holds, held)
  const wait = held === undefined ? undefined : shownRow(holds, holdOrder.current, held)?.r
  const stepWait = (d: 1 | -1) => {
    const to = waiting[waiting.findIndex((r) => r.id === wait?.id) + d]
    if (to) setHeld(to.id)
  }
  const settle = (r: InboxItem) => setSheet({
    title: 'Settle this follow-up?', lead: r.ask,
    target: [['project', r.project], ['source', r.followup?.origin ?? '']],
    note: 'Ticks its line in the source note, dated today. Nothing is sent.', ok: 'Settled',
    run: async () => { void ua.run(answerId(r.id), () => act.inboxHide(r.id), { until: closed(r.id) }) },
  })
  const waitError = wait ? ua.error(answerId(wait.id)) : ''
  const setSel = (k: string, done = false) => { setHeld(undefined); setSelRaw(k); setPast(done); setChoiceRaw(undefined) }
  const step = (d: 1 | -1) => {
    const n = shown.findIndex((r) => r.key === picked?.key)
    const to = shown[n + d]
    if (to) setSel(to.key)
  }
  const line = (r: AnswerRow) => lineOf(r, missions)

  const hide = (r: InboxItem) => setSheet({
    title: 'Hide this item?', lead: 'It leaves the inbox without a reply.',
    target: [['item', short(r.id)], ['project', r.project]],
    note: 'Same as crow inbox hide. Logged with surface nest.', ok: 'Hide',
    run: async () => {
      void ua.run(answerId(r.id), () => act.inboxHide(r.id, afkText).catch((e: unknown) => {
        if (afkText && e instanceof ApiError && e.status === 409) reread()
        throw e
      }), { until: closed(r.id) })
    },
  })
  // Same sheet the Desk had for flagged mail: it changes the Outlook flag only.
  const flag = (m: Mail, verb: 'done' | 'snooze') => setSheet({
    title: verb === 'done' ? 'Mark done' : 'Snooze', lead: verb === 'done' ? 'Marks the Outlook flag as complete.' : 'Moves the Outlook flag to tomorrow.',
    target: [['mail', m.subject]], note: 'Changes the Outlook flag only; nothing is sent.', ok: verb === 'done' ? 'Done' : 'Snooze',
    run: async () => { void ua.run(mailId(m.id), () => act.mail(m.id, verb), { until: (s) => !answerOf(s).some((x) => x.kind === 'mail' && x.item.id === m.id) }) },
  })
  const mail = useMail(picked?.kind === 'mail' ? picked.item : undefined)
  const pa = live(picked)
  const agent = pa && promptOf(pa) ? pa : undefined
  const reply = (ag: Agent, call: (id: string, detail: string) => Promise<LiveReply>) => {
    const pr = promptOf(ag)
    if (!pr) return
    void ua.run(promptId(ag.pid), () => call(pr.id, pr.detail), {
      until: (s) => { const x = dispatchOf(s.sections.dispatch).agents.find((y) => y.pid === ag.pid); return !x || promptOf(x)?.id !== pr.id },
      done: () => mark(ag.pid, pr.id),
    })
  }
  const prompt = {
    agent, busy: !!agent && ua.pending(promptId(agent.pid)), error: agent ? ua.error(promptId(agent.pid)) : '',
    answer: (ag: Agent, key: 'allow' | 'deny') => reply(ag, (id, detail) => act.answer(ag.pid, id, key, key === 'allow' ? detail : undefined)),
    // Cancel on a question asks first (item_546); Deny on a permission stays one tap.
    cancel: (ag: Agent) => { const p = promptOf(ag); if (p) setSheet(cancelQuestion(p, agentName(ag), () => prompt.answer(ag, 'deny'))) },
    ask: (ag: Agent, answers: AskAnswer[]) => reply(ag, (id) => act.ask(ag.pid, id, answers)),
  }
  // A finished run is acted on here, with the Desk actions and the same confirm sheet: land it,
  // keep its branch, fix a stopped landing, or open the MR of a work run (item_499).
  const run = picked?.kind === 'prompt' && picked.item.kind === 'run' && (picked.item.land || picked.item.open_mr) ? picked.item : undefined
  const runActs = run ? runActsOf(run, {
    busy: ua.pending(runId(run)),
    land: () => setSheet({
      title: run.land?.state === 'stopped' ? 'Retry landing' : 'Land on main', ...landText(run), ok: 'Land on main',
      run: async () => {
        void ua.run(runId(run), () => act.landRun(run.source.ref), { until: (s) => {
          const w = answerOf(s).find((x) => x.kind === 'prompt' && x.item.id === run.id)
          return !w || (w.kind === 'prompt' && w.item.land?.state !== run.land?.state)
        } })
      },
    }),
    keep: () => { void ua.run(runId(run), () => act.dismissRun(run.source.ref), { until: (s) => !answerOf(s).some((x) => x.kind === 'prompt' && x.item.id === run.id) }) },
    session: (prompt) => { void ua.run(runId(run), () => act.start({ project: run.project, prompt })) },
  }) : undefined
  const runError = run ? ua.error(runId(run)) : ''
  const said = picked?.kind === 'mail' ? ua.error(mailId(picked.item.id)) : ''
  // Every verb sends the question answers ahead of the note; the validating ones wait for
  // the blocking questions.
  const planSend = async (v: InboxVerb) => {
    if (await a.send(v, undefined, undefined, plan.words)) plan.reset()
  }
  const planOff = (v: InboxVerb) => VALIDATING.includes(v) && plan.open.length > 0
  return { read, swapped: nowAs.swapped, planMode, plan, planSend, planOff, said, prompt, runActs, runError, filter, setFilter, rows, shown, waiting, done, decided, boards, pick, count, held, wait, hold: setHeld, stepWait, settle, waitError, now: snap.now, sel: wait ? undefined : picked?.key, setSel, picked, q, a, design, opts, chosen, setChoice, cardMode, cards, answer, review, shots, docMode, docRoute, cm, docSend, open, setOpen, step, missions, line, hide, flag, mail, sheet, setSheet, agents }
}
type I = ReturnType<typeof useInbox>

const runId = (w: WorkItem) => `run:${w.source.ref}`
const runRoute = (w: WorkItem) => w.land?.state === 'queued' ? `It lands by itself. Keep on branch ${w.land.auto ? 'stops it' : 'takes the tap back'}.`
  : w.land?.state === 'unclear' ? 'Nothing lands from here. Open the run to see where it worked.'
  : w.land ? `Lands ${w.land.branch} on ${w.land.main}. A sheet lists the commits first.` : 'Opens a repo session that prepares the MR.'
interface RunDo { busy: boolean; land: () => void; keep: () => void; session: (prompt: string) => void }
// The actions of a finished run, main one first, Open last.
export function runActsOf(w: WorkItem, on: RunDo): Act[] {
  const off = on.busy || w.land?.state === 'landing'
  const open: Act = { key: 'open', label: 'Open', href: workHref(w) }
  if (!w.land) return [{ key: 'mr', label: on.busy ? 'Opening…' : 'Open MR', tone: 'p', run: () => on.session(mrPrompt(w)), off }, open]
  const stopped = w.land.state === 'stopped'
  if (w.land.state === 'unclear') return [{ key: 'keep', label: 'Dismiss', run: on.keep, off }, open]
  return [
    ...(w.land.state === 'queued' ? [] : [{ key: 'land', label: w.land.state === 'landing' ? 'Landing…' : on.busy ? 'Working…' : stopped ? 'Retry landing' : 'Land on main', tone: 'p', run: on.land, off } as Act]),
    ...(stopped ? [{ key: 'fix', label: 'Fix in a session', run: () => on.session(fixPrompt(w)), off }] : []),
    { key: 'keep', label: 'Keep on branch', run: on.keep, off },
    open,
  ]
}

// A done row the reader opens read only: a crow ask (item_381), a mission question with
// boards (item_487).
const opensDone = (r: InboxItem) => r.source === 'ask' || (r.source === 'questions' && images(r).length > 0)
const mailId = (id: string) => `mail:${id}`
const promptId = (pid: number) => `prompt:${pid}`
// The row is answered or hidden in the server data.
const closed = (id: string) => (s: Snapshot) => !s.inbox.some((r) => r.id === id && r.state === 'open')

// ---- list ----
function Row({ i, r }: { i: I; r: AnswerRow }) {
  const g = useContext(Gd)
  const l = i.line(r)
  const on = r.key === i.sel
  return (
    <button type="button" className={`irow${on ? ' on' : ''}`} aria-pressed={on} onClick={() => { i.setSel(r.key); i.setOpen(true) }}
      aria-label={`${l.title}, ${l.sub.join(', ')}${l.at ? `, ${l.at}` : ''}`}>
      <span className={`ic k-${kindOf(r)}`} {...(g ? tagOf(inboxTag(r)) : {})}><Icon k={iconOf(r)} /></span>
      <span className="t"><b>{l.title}</b><span>{g ? joined(gSub(r, l)) : l.sub.join(' · ')}</span></span>
      {l.at && <span className="tm num">{l.at}</span>}
    </button>
  )
}

// A follow-up (item_238) opens in the reader: what waits, since when, and what comes next.
function WaitRow({ i, r }: { i: I; r: InboxItem }) {
  const on = i.wait?.id === r.id
  const g = useContext(Gd)
  const age = followupAge(r, i.now)
  const when = r.followup?.due || age === null ? followupWhen(r) : `${age} d`
  const sub = [r.project, ...(r.followup?.expected ? [`expects ${r.followup.expected}`] : []), ...(r.followup ? [r.followup.origin] : [])].filter(Boolean)
  return (
    <button type="button" className={`irow wait${on ? ' on' : ''}`} data-id={r.id} aria-pressed={on} onClick={() => { i.hold(r.id); i.setOpen(true) }}>
      <span className="ic k-followup" {...(g ? tagOf(followupTag(r)) : {})}><Icon k="followup" /></span>
      <span className="t"><b>{r.ask}</b><span>{g ? joined(sub) : sub.join(' · ')}</span></span>
      {when && <span className="tm num">{when}</span>}
    </button>
  )
}

// An answered crow ask opens read only (item_381); other done rows only list.
function DoneRow({ i, r }: { i: I; r: InboxItem }) {
  const g = useContext(Gd)
  const at = time(r.answered!)
  const how = `${r.state === 'dropped' ? 'hidden' : 'answered'} ${at}`
  const key = `q:${r.id}`
  const opens = i.decided.some((x) => x.key === key)
  const on = opens && i.sel === key
  const inner = (
    <>
      <span className="ic k-done" {...(g ? tagOf({ tag: 'DONE', tone: 'd' }) : {})}><Icon k="done" /></span>
      <span className="t"><b>{r.ask}</b><span>{g ? <>{how}<Sep />{r.project}</> : `${how} · ${r.project}`}</span></span>
      <span className="tm num">{at}</span>
    </>
  )
  if (!opens) return <div className="irow done" data-id={r.id}>{inner}</div>
  return <button type="button" className={`irow done${on ? ' on' : ''}`} data-id={r.id} aria-pressed={on} onClick={() => { i.setSel(key, true); i.setOpen(true) }}>{inner}</button>
}

function List({ i }: { i: I }) {
  const show = (k: InboxKind) => i.filter === 'all' || i.filter === k
  return (
    <section className="pn ilist" aria-label="Inbox">
      <div className="grp c-n"><span>To answer</span><span className="num">{i.shown.length}</span></div>
      <div className="alist">
        {i.shown.map((r) => <Row key={r.key} i={i} r={r} />)}
        {i.shown.length === 0 && <div className="sm empty">Nothing to answer.</div>}
      </div>
      {show('followup') && (
        <>
          <div className="grp c-q"><span>Waiting on others</span><span className="num">{i.waiting.length}</span></div>
          <div className="alist">{i.waiting.map((r) => <WaitRow key={r.id} i={i} r={r} />)}</div>
          {i.waiting.length === 0 && <div className="sm empty">No follow-up tracked yet.</div>}
        </>
      )}
      {i.done.length > 0 && (
        <>
          <div className="grp c-d"><span>Done today</span><span className="num">{i.done.length}</span></div>
          <div className="alist">{i.done.map((r) => <DoneRow key={r.id} i={i} r={r} />)}</div>
        </>
      )}
    </section>
  )
}

function Rail({ i }: { i: I }) {
  const item = (k: Filter, label: string, n: number) => (
    <button key={k} type="button" className={`kind${i.filter === k ? ' on' : ''}`} aria-pressed={i.filter === k} onClick={() => i.setFilter(k)}>
      <span>{label}</span><span className="num">{n}</span>
    </button>
  )
  return (
    <nav className="pn rail" aria-label="Kinds">
      <div className="grp"><span>Kinds</span></div>
      {item('all', 'All', i.rows.length)}
      {KINDS.map(([k, l]) => item(k, l, i.count(k)))}
      <div className="grp"><span>Log</span></div>
      <Link className="kind log" href="/reports"><span><b>Reports</b><span className="sm">read only</span></span><span className="chev">›</span></Link>
    </nav>
  )
}

function Chips({ i }: { i: I }) {
  const g = useContext(Gd)
  const chip = (k: Filter, label: string, n: number) => (
    <button key={k} type="button" className={`ichip${i.filter === k ? ' on' : ''}`} aria-pressed={i.filter === k} onClick={() => i.setFilter(k)}>
      {label} {g ? <span className="n num">{n}</span> : n}
    </button>
  )
  return (
    <div className="ichips" role="group" aria-label="Kinds">
      {chip('all', 'All', i.rows.length)}
      {KINDS.map(([k, l]) => chip(k, l, i.count(k)))}
    </div>
  )
}

// ---- reader ----
// The asking session's cache mark (item_470): hot with minutes left, or cold with the resume cost.
const askCache = (q: InboxItem, agents: Agent[]) => cacheLine(askAgent(q.session, agents)?.cache)

const APPROVAL_ROUTE = 'The waiting session runs it on Approve and stops on Reject. Nothing runs if the text changes.'
function Route({ i }: { i: I }) {
  const p = i.picked!
  if (p.kind === 'mail') return <div className="route">→ Save draft goes to Outlook Drafts · Done and Snooze change the flag · nothing is sent</div>
  if (p.kind === 'prompt') return <div className="route">{i.prompt.agent ? `→ answer goes to the waiting ${p.item.kind} · Open shows it` : i.runActs ? runRoute(p.item) : `→ opens the waiting ${p.item.kind}`}</div>
  if (isApproval(p.item)) return <div className="route">→ {APPROVAL_ROUTE}</div>
  if (i.docMode) return <div className="route">→ {i.docRoute}</div>
  if (isAsk(p.item)) return <div className="route">→ answer goes to the asking session · {askCache(p.item, i.agents) ?? 'kept for crow ask wait if it closed'}</div>
  if (isAfk(p.item)) return <div className="route">→ answer goes to the AFK queue · {p.item.file}</div>
  const m = i.missions.find((x) => x.id === p.item.mission)
  return <div className="route">→ answer goes to mission {m ? title(m) : short(p.item.mission)} · it resumes</div>
}

function Answer({ i }: { i: I }) {
  const p = i.picked!
  if (p.kind === 'mail') {
    return (
      <>
        <ReplyBox m={i.mail} />
        <div className="btnrow">
          <button type="button" className="btn p" onClick={() => void i.mail.save()} disabled={i.mail.busy || !i.mail.text.trim()} aria-busy={i.mail.busy}>{i.mail.busy ? 'Saving…' : 'Save draft'}</button>
          <button type="button" className="btn" onClick={() => i.flag(p.item, 'done')}>Done</button>
          <button type="button" className="btn" onClick={() => i.flag(p.item, 'snooze')}>Snooze</button>
        </div>
      </>
    )
  }
  if (i.runActs) return <div className="btnrow">{i.runActs.map((a) => <ActBtn key={a.key} a={a} />)}</div>
  if (p.kind === 'prompt') return <div className="btnrow"><Link className={`btn${i.prompt.agent ? '' : ' p'}`} href={workHref(p.item)}>Open</Link></div>
  const item = i.a.item
  const r = p.item
  if (isApproval(r)) return <ApprovalActs r={item ?? r} a={i.a} seen={i.read} />
  // An answered crow ask is read only.
  if (r.source === 'ask' && r.state !== 'open') return null
  if (!answerable(item, i.a.mission)) return null
  // A board ask is answered on its boards (item_381); only Hide stays here.
  // A board ask (item_392): the general note, then Approve once a board is picked.
  if (i.boards) {
    if (r.state !== 'open' || i.pick.sent) return null
    return (
      <>
        <BoardNote i={i} />
        <div className="btnrow">
          <BoardSum i={i} />
          <button type="button" className="btn p" onClick={() => void i.pick.approve()} disabled={i.pick.busy || !i.pick.ready} aria-busy={i.pick.busy}>{i.pick.busy ? 'Sending…' : 'Approve'}</button>
          <button type="button" className="btn x hide" onClick={() => i.hide(r)} disabled={i.pick.busy}>Hide</button>
        </div>
      </>
    )
  }
  if (i.cardMode) {
    return (
      <div className="btnrow">
        <CardSum i={i} />
        <button type="button" className="btn p" onClick={i.review} disabled={i.a.busy || !ready(i.answer)}>Review answer</button>
        {r.state === 'open' && <button type="button" className="btn x hide" onClick={() => i.hide(r)} disabled={i.a.busy}>Hide</button>}
      </div>
    )
  }
  if (i.docMode) return <DocAnswer i={i} />
  if (i.planMode) {
    return (
      <>
        <input className="inote" placeholder="Note (optional), sent with the answers" aria-label="Note"
          value={i.a.text} onChange={(e) => i.a.setText(e.target.value)} disabled={i.a.busy} />
        <div className="btnrow">
          {item.verbs.map((v, n) => (
            <button key={v} type="button" className={`btn${n === 0 ? ' p' : REJECT.includes(v) ? ' x' : ''}`}
              onClick={() => void i.planSend(v)} disabled={i.a.busy || i.planOff(v)} aria-busy={i.a.busy}>{n === 0 && i.a.busy ? 'Sending…' : verbLabel(v)}</button>
          ))}
          {r.state === 'open' && <button type="button" className="btn x hide" onClick={() => i.hide(r)} disabled={i.a.busy}>Hide</button>}
        </div>
        <PlanOpen i={i} />
      </>
    )
  }
  const pv = i.opts.choices.length ? pickVerb(item.verbs) : undefined
  const lead = (c: GateChoice) => leadOf(i, item, c)
  const letter = (c: GateChoice) => LETTERS[i.opts.choices.indexOf(c)]
  const rest = item.verbs.filter((v) => v !== pv)
  return (
    <>
      <input className="inote" placeholder={i.shots ? ANSWER_HINT : 'Change or note (optional)'} aria-label={i.shots ? ANSWER_HINT : 'Change or note'}
        value={i.a.text} onChange={(e) => i.a.setText(e.target.value)} disabled={i.a.busy} />
      <div className="btnrow">
        {pv && i.chosen && (
          <button type="button" className="btn p" onClick={() => i.a.send(pv, lead(i.chosen!))} disabled={i.a.busy} aria-busy={i.a.busy}>
            {i.a.busy ? 'Sending…' : `Pick ${letter(i.chosen)}`}
          </button>
        )}
        {pv && !i.design && i.opts.choices.filter((c) => c !== i.chosen).map((c) => (
          <button key={c.id} type="button" className="btn" onClick={() => i.setChoice(c.id)} disabled={i.a.busy}>{letter(c)}</button>
        ))}
        {rest.map((v, n) => (
          <button key={v} type="button" className={`btn${!pv && n === 0 ? ' p' : REJECT.includes(v) ? ' x' : ''}`}
            onClick={() => i.a.send(v)} disabled={i.a.busy || answerOff(i, v)} aria-busy={i.a.busy}>{!pv && n === 0 && i.a.busy ? 'Sending…' : verbLabel(v)}</button>
        ))}
        {r.state === 'open' && <button type="button" className="btn x hide" onClick={() => i.hide(r)} disabled={i.a.busy}>Hide</button>}
      </div>
    </>
  )
}

// Doc review (item_351): Approve, Ask for changes with the comment count, Reject. The one with
// the weight is Approve until a comment exists.
const changeLabel = (n: number, req?: boolean) => n ? <>{req ? 'Request changes' : 'Ask for changes'}<b className="dcnt inb num" aria-label={`${n} comment${n > 1 ? 's' : ''}`}>{n}</b></> : req ? 'Request changes' : 'Ask for changes'
function DocAnswer({ i }: { i: I }) {
  const n = i.cm.list.length
  const v = docVerbs(i.a.item!)
  const r = i.picked!.item as InboxItem
  const b = i.a.busy
  return (
    <>
      <input className="inote" placeholder="General note (optional)" aria-label="General note"
        value={i.a.text} onChange={(e) => i.a.setText(e.target.value)} disabled={b} />
      <div className="btnrow">
        {v.approve && <button type="button" className={`btn${n ? '' : ' p'}`} onClick={() => void i.docSend('approve')} disabled={b}>Approve</button>}
        {v.change && <button type="button" className={`btn${n ? ' p' : ''}`} onClick={() => void i.docSend('change')} disabled={b} aria-busy={b}>{b ? 'Sending…' : changeLabel(n)}</button>}
        {v.reject && <button type="button" className="btn x" onClick={() => void i.docSend('reject')} disabled={b}>Reject</button>}
        {r.state === 'open' && <button type="button" className="btn x hide" onClick={() => i.hide(r)} disabled={b}>Hide</button>}
      </div>
    </>
  )
}

// A plan or doc ask with no options reads in the ask viewer shell (item_395, 393-A approval ask):
// Report and Files tabs, the doc as the page, the note and the verbs on one bar. A mission question
// the row cannot pick (no pick verb) stays out.
const viewerOf = (i: I) => !!i.picked && i.picked.kind === 'ask' && !isAfk(i.picked.item) && !isApproval(i.picked.item) && !i.design && !i.cardMode && !i.planMode
  && !(i.opts.choices.length && pickVerb(i.picked.item.verbs)) && docsOf(i.picked.item).length > 0
  // Screenshots on a question (item_463) are figures answered in words, not a report to approve.
  && !i.shots
// The approval verbs under their answer names; anything else keeps its own.
const VIEW_VERB: Partial<Record<InboxVerb, string>> = { go: 'Approve', approve: 'Approve', ok: 'Approve', dig: 'Request changes', change: 'Request changes', no: 'Reject' }

function ViewerBody({ r, cm }: { r: InboxItem; cm?: DocComments }) {
  const [tab, setTab] = useState<'report' | 'files'>('report')
  const files = docsOf(r).length - 1
  return (
    <div className="av-report">
      <div className="av-tabs" role="tablist" aria-label="Views">
        <button type="button" role="tab" aria-selected={tab === 'report'} className={tab === 'report' ? 'on' : ''} onClick={() => setTab('report')}>Report</button>
        {files > 0 && <button type="button" role="tab" aria-selected={tab === 'files'} className={tab === 'files' ? 'on' : ''} onClick={() => setTab('files')}>Files<span className="n">{files}</span></button>}
      </div>
      <DocView key={tab} r={r} part={tab} cm={cm} />
    </div>
  )
}

// One follow-up: who, since when, what the owner does then, and where the line lives. Settled
// ticks that line; Ask CR-0W to check sends the question to the chat, which only reports.
function WaitReader({ i, r, back }: { i: I; r: InboxItem; back?: () => void }) {
  const g = useContext(Gd)
  const b = useButler()
  const laptop = useMedia(LAPTOP)
  const [sent, setSent] = useState('')
  const swipe = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!back) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') back() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const f = r.followup
  const age = followupAge(r, i.now)
  const n = i.waiting.findIndex((x) => x.id === r.id)
  const meta = [r.project, ...(age === null ? [] : [age === 0 ? 'written today' : `waiting ${age} day${age === 1 ? '' : 's'}`]), ...(f?.due ? [followupWhen(r)] : [])].filter(Boolean)
  const pager = (
    <div className="rnav">
      <span className="num">{`${n + 1} of ${i.waiting.length}`}</span>
      <button type="button" className="btn" aria-label="Previous" onClick={() => i.stepWait(-1)} disabled={n <= 0}>‹</button>
      <button type="button" className="btn" aria-label="Next" onClick={() => i.stepWait(1)} disabled={n >= i.waiting.length - 1}>›</button>
    </div>
  )
  const head = f?.who ? `Waiting on ${f.who}` : 'Waiting on others'
  const row = (label: string, text?: string | null) => text ? <><h3 className="sh">{label}</h3><div className="body">{text}</div></> : null
  const content = <>
    {row('What waits', f?.text || r.ask)}
    {row('Expected', f?.expected)}
    {row('Then', f?.next)}
    {row('Written', [f?.since, f?.origin].filter(Boolean).join(', '))}
  </>
  const foot = (
    <div className="foot">
      {i.waitError && <div className="err" role="alert">{i.waitError}</div>}
      <div className="btnrow">
        {f?.settle && <button type="button" className="btn p" onClick={() => i.settle(r)}>Settled</button>}
        {b && <button type="button" className="btn" disabled={sent === r.id} onClick={() => { setSent(r.id); void b.say(checkPrompt(r), laptop ? 'nest' : 'phone') }}>{sent === r.id ? 'Asked CR-0W' : 'Ask CR-0W to check'}</button>}
        <span className="route">{f?.settle ? 'Settled ticks the line in its source note.' : `To settle it, ${f?.answer ?? 'edit its source line'}.`}</span>
      </div>
    </div>
  )
  return (
    <section className="pn read" aria-labelledby="rt" aria-live="polite"
      onTouchStart={back && ((e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } })}
      onTouchEnd={back && ((e) => {
        const s = swipe.current
        swipe.current = null
        if (!s) return
        const dx = e.changedTouches[0].clientX - s.x
        const dy = e.changedTouches[0].clientY - s.y
        if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) i.stepWait(dx < 0 ? 1 : -1)
      })}>
      {g ? <>
        <header className="rh">
          {back && <button type="button" className="back" onClick={back}>‹ Inbox</button>}
          {back && pager}
          <h2 id="rt" className="rt">{head}</h2>
        </header>
        <div className="meta">{joined(meta)}{!back && pager}</div>
      </> : <>
        <h2 id="rt" className="rt">{head}</h2>
        <div className="meta">{meta.join(' · ')}</div>
      </>}
      {content}
      {foot}
    </section>
  )
}

function Reader({ i, back }: { i: I; back?: () => void }) {
  if (i.wait) return <WaitReader i={i} r={i.wait} />
  const p = i.picked
  if (!p) return <section className="pn read"><div className="sm">Inbox is empty.</div></section>
  const l = i.line(p)
  const d = i.design
  const meta = d ? [...l.sub, `${d.letters.length} options × ${d.scenarios.length} scenario${d.scenarios.length > 1 ? 's' : ''}`]
    : p.kind === 'ask' && !isAsk(p.item) && !isAfk(p.item) && !isApproval(p.item) ? [...l.sub, `v${p.item.version}`, p.item.file] : l.sub
  return (
    <section className="pn read" aria-labelledby="rt" aria-live="polite">
      {back && <button type="button" className="btn back" onClick={back}>← Inbox</button>}
      <h2 id="rt" className="rt">{headOf(p, l, i.opts.q)}</h2>
      <div className="meta">{meta.join(' · ')}</div>
      <Body i={i} />
      <div className="foot">
        {i.a.error && <div className="err" role="alert">{i.a.error}</div>}
        {i.said && <div className="err" role="alert">{i.said}</div>}
        {i.swapped && !i.a.error && <div className="stale" role="alert"><b>THE LIST CHANGED</b><span className="sm">This row now holds another question. Read it before you answer.</span></div>}
        {i.a.newer && <div className="stale" role="alert"><b>THE MISSION MOVED ON · NOW V{i.a.mission?.version}</b><span className="sm">Your text is kept.</span></div>}
        <Answer i={i} />
        <Route i={i} />
      </div>
    </section>
  )
}

// The reader heading: the full title of a crow ask or AFK decision, never the clipped row text (item_469).
const headOf = (p: NonNullable<I['picked']>, l: Line, q?: GateQuestion) => (p.kind === 'ask' && (isAsk(p.item) || isAfk(p.item)) && q?.title) || l.title

// A crow ask's context, then its question (item_469): every ask reads the same way.
export function AskContext({ q }: { q: GateQuestion }) {
  return <>
    <h3 className="sh">Context</h3>
    <div className="body">{q.summary}</div>
    <h3 className="sh">Question</h3>
    <div className="body">{q.text}</div>
  </>
}

// An AFK decision (item_549): the heading asks the full question, then its context as Markdown.
function AfkContext({ q }: { q?: GateQuestion }) {
  return q?.summary ? <><h3 className="sh">Context</h3><div className="docv"><Markdown text={q.summary} /></div></> : null
}

// After the options: the recommendation when no option carries its tag, then the fuller
// document, closed until asked for.
function AfkMore({ r, q }: { r: InboxItem; q?: GateQuestion }) {
  const [open, setOpen] = useState(false)
  const d = docsOf(r)[0]
  return <>
    {q?.recommend && !q.recommended && <><h3 className="sh">Recommendation</h3><div className="body">{q.recommend}</div></>}
    {d && <>
      <h3 className="sh">Document</h3>
      <div className="btnrow"><button type="button" className="btn" aria-expanded={open} onClick={() => setOpen((x) => !x)}>{open ? 'Close' : 'Open'} {d.name}</button></div>
      {open && <DocView r={r} />}
    </>}
  </>
}

function Body({ i }: { i: I }) {
  const p = i.picked!
  const inner = useMedia(INNER)
  if (p.kind === 'mail') return <Thread m={i.mail} />
  if (p.kind === 'prompt') return <PromptBody i={i} why={p.item.why} />
  const r = i.a.item ?? p.item
  if (isApproval(r)) return <ApprovalText key={r.id} r={r} seen={i.read} />
  const { q, choices } = i.opts
  if (i.design && i.boards) return <>{q?.summary ? <AskContext q={q} /> : <div className="body">{r.ask}</div>}<BoardStage key={r.id} r={p.item} d={i.design} q={q} qs={q ? [q] : undefined} pick={i.pick} phone={!inner}
    report={docsOf(p.item).length > 0 ? <DocView r={p.item} /> : undefined} /></>
  if (viewerOf(i)) return <ViewerBody key={r.id} r={r} cm={i.docMode ? i.cm : undefined} />
  if (i.design) return <><Stage key={r.id} r={r} d={i.design} on={i.chosen?.id ?? i.design.letters[0]} go={i.setChoice} /><div className="body">{r.ask}</div></>
  return (
    <>
      {isAfk(r) ? <AfkContext q={q} /> : q?.summary ? <AskContext q={q} /> : <>
        <h3 className="sh">Context</h3>
        <div className="body">{q && q.text !== r.ask ? `${r.ask}\n\n${q.text}` : r.ask}</div>
      </>}
      {i.planMode && <PlanQuestions i={i} />}
      {!isAfk(r) && <DocView key={r.id} r={r} cm={i.docMode ? i.cm : undefined} />}
      {i.shots && <Figures key={`f:${r.id}`} r={r} />}
      {i.cardMode && <Cards i={i} />}
      {!i.cardMode && choices.length > 0 && (
        <>
          <h3 className="sh">Options</h3>
          <div className="opts" role="radiogroup" aria-label="Options">
            {choices.map((c, n) => (
              <button key={c.id} type="button" role="radio" aria-checked={c === i.chosen}
                className={`opt${c === i.chosen ? ' on' : ''}`} onClick={() => i.setChoice(c.id)}>
                <b>{LETTERS[n]}</b><span className="f1">{c.label}{c.note && <span className="sm"> {c.note}</span>}</span>
                {c.id === q?.recommended && <span className="tag">recommended</span>}
              </button>
            ))}
          </div>
        </>
      )}
      {isAfk(r) && <AfkMore key={`d:${questionsKey(r)}`} r={r} q={q} />}
    </>
  )
}

// Every question of the version with its choices (item_423): a pick per question, words for
// a question without choices.
export function PlanQuestions({ i }: { i: I }) {
  const { qs, value, set } = i.plan
  const busy = i.a.busy
  return (
    <>
      <h3 className="sh">Questions <span className="num">{qs.length}</span></h3>
      <div className="pqs">
        {qs.map((q, k) => (
          <div key={q.id} className="pq" role="group" aria-label={`Question ${k + 1} of ${qs.length}`}>
            <div className="pqt"><b className="num">{q.id}</b><span className="f1">{q.text}</span>{q.blocking && <span className="tag">blocking</span>}</div>
            {q.choices?.length ? (
              <div className="opts" role="radiogroup" aria-label={`Options for ${q.id}`}>
                {q.choices.map((c, n) => {
                  const on = value(q) === c.id
                  return (
                    <button key={c.id} type="button" role="radio" aria-checked={on} disabled={busy}
                      className={`opt${on ? ' on' : ''}`} onClick={() => set(q, c.id)}>
                      <b>{LETTERS[n]}</b><span className="f1">{c.label}{c.note && <span className="sm"> {c.note}</span>}</span>
                      {c.id === q.recommended && <span className="tag">recommended</span>}
                    </button>
                  )
                })}
              </div>
            ) : (
              <input className="inote" placeholder="Your answer" aria-label={`Answer to ${q.id}`} disabled={busy}
                value={value(q)} onChange={(e) => set(q, e.target.value)} />
            )}
          </div>
        ))}
      </div>
    </>
  )
}

// Why Go waits: the blocking questions still open.
function PlanOpen({ i }: { i: I }) {
  const open = i.plan.open
  if (!open.length || !i.a.item?.verbs.some((v) => VALIDATING.includes(v))) return null
  return <div className="sm pqopen">Answer {open.join(', ')} to approve.</div>
}

function PromptBody({ i, why }: { i: I; why?: string }) {
  const { agent, busy, error, answer, cancel, ask } = i.prompt
  return (
    <>
      <div className="body">{why ?? 'Waiting on you.'}</div>
      {agent && <PromptAnswer a={agent} who={agentName(agent)} busy={busy} onAnswer={(k) => answer(agent, k)} onCancel={() => cancel(agent)} onAsk={(x) => ask(agent, x)} />}
      {(error || i.runError) && <div className="err" role="alert">{error || i.runError}</div>}
    </>
  )
}

// An ask with fewer options than images (one plan, several figures): every image in order,
// captioned with its file name, each zoomed on its own.
function Figures({ r }: { r: InboxItem }) {
  const src = useSource()
  const [big, setBig] = useState<number>()
  if (!src.docUrl) return null
  const url = (a: string) => src.docUrl!(r.id, a)
  const name = (a: string) => a.split('/').pop() ?? a
  const all = images(r)
  const step = (k: 1 | -1) => setBig((i) => i === undefined ? i : (i + k + all.length) % all.length)
  return (
    <>
      <h3 className="sh">Figures</h3>
      <div className="figs">
        {images(r).map((a, n) => (
          <figure key={a} className="fig">
            <button type="button" className="docimg" aria-label={`Zoom ${name(a)}`} onClick={() => setBig(n)}>
              <img src={url(a)} alt={name(a)} loading="lazy" />
            </button>
            <figcaption><b>{n + 1}</b> {name(a)}</figcaption>
          </figure>
        ))}
      </div>
      {big !== undefined && all[big] && <ImageViewer src={url(all[big])} name={name(all[big])} step={step} pos={`${big + 1} / ${all.length}`} onClose={() => setBig(undefined)} />}
    </>
  )
}

// ---- docs (item_354): the row's Markdown and PDF files, read in place ----
// With cm (item_351, option A) a paragraph takes comments: + in the gutter, a numbered mark,
// the card under its paragraph. A PDF takes page comments under the frame.
function DocView({ r, cm, part }: { r: InboxItem; cm?: DocComments; part?: 'report' | 'files' }) {
  const src = useSource()
  const all = docsOf(r)
  const docs = part === 'report' ? all.slice(0, 1) : part === 'files' ? all.slice(1) : all
  const [at, setAt] = useState(0)
  const d: RowDoc | undefined = docs[at]
  const [text, setText] = useState<{ key: string; md?: string; err?: string }>()
  const [ed, setEd] = useState<{ block?: number; page?: number; id?: number; text: string }>()
  const [on, setOn] = useState<number>()
  const [page, setPage] = useState('1')
  const [ptext, setPtext] = useState('')
  const [big, setBig] = useState(false)
  const key = d ? `${r.id}:${d.path ?? ''}` : ''
  useEffect(() => {
    if (!d || d.pdf || d.img || !src.docText) return
    let live = true
    src.docText(r.id, d.path).then(md => live && setText({ key, md }), (e: unknown) => live && setText({ key, err: e instanceof Error ? e.message : String(e) }))
    return () => { live = false }
  }, [key])
  if (!d || !src.docUrl) return null
  const url = src.docUrl(r.id, d.path)
  const cur = text?.key === key ? text : undefined
  const order = cm ? ordered(cm.list, docs.map((x) => x.name)) : []
  const mine = order.filter((c) => c.doc === d.name)
  const num = (c: DocComment) => order.indexOf(c) + 1
  const editor = (quote: string, save: (t: string) => void) => (
    <div className="dcm ed">
      <div className="dq">{quote}</div>
      <textarea className="inote" autoFocus rows={2} placeholder="Say what to change" aria-label="Comment" value={ed?.text ?? ''}
        onChange={(e) => setEd((x) => x && { ...x, text: e.target.value })} />
      <div className="dft"><span className="f1" />
        <button type="button" className="btn" onClick={() => setEd(undefined)}>Cancel</button>
        <button type="button" className="btn p" disabled={!ed?.text.trim()} onClick={() => { save(ed?.text ?? ''); setEd(undefined) }}>{ed?.id ? 'Save' : 'Add comment'}</button>
      </div>
    </div>
  )
  const card = (c: DocComment) => ed?.id === c.id
    ? <Fragment key={c.id}>{editor(c.page !== undefined ? `page ${c.page}` : `“${c.quote}”`, (t) => cm?.edit(c.id, t))}</Fragment>
    : (
      <div className="dcm" key={c.id}>
        <div className="dq"><b className="dn">{num(c)}</b><span className="f1">{c.page !== undefined ? `page ${c.page}` : `“${c.quote}”`}</span></div>
        <div className="dtx">{c.text}</div>
        <div className="dft"><span>you · {c.at}</span><span className="f1" />
          <button type="button" className="lnk" onClick={() => setEd({ id: c.id, text: c.text })}>Edit</button>
          <button type="button" className="lnk" onClick={() => cm?.remove(c.id)}>Delete</button>
        </div>
      </div>
    )
  const md = (body: string) => {
    if (!cm) return <div className="docmd"><Markdown text={body} /></div>
    return (
      <div className="docmd cmt">
        {blocksOf(body).map((b, n) => {
          if (isHeading(b)) return <div key={n} className="dblk"><Markdown text={b} /></div>
          const cs = mine.filter((c) => c.block === n)
          return (
            <Fragment key={n}>
              <div className={`dblk c${cs.length ? ' has' : ''}${on === n ? ' on' : ''}`} onClick={() => setOn(n)}>
                {cs.length > 0 && <span className="dmark" aria-hidden>{num(cs[0])}</span>}
                <button type="button" className="dadd" aria-label="Comment on this paragraph"
                  onClick={(e) => { e.stopPropagation(); setEd({ block: n, text: '' }) }}>+<span className="dlab"> Comment</span></button>
                <Markdown text={b} />
              </div>
              {cs.map(card)}
              {ed?.block === n && ed.id === undefined && editor(`“${quoteOf(b)}”`, (t) => cm.add({ doc: d.name, block: n, quote: quoteOf(b), text: t }))}
            </Fragment>
          )
        })}
      </div>
    )
  }
  const addPage = () => {
    const pg = Math.max(1, Math.floor(Number(page)) || 1)
    if (!ptext.trim() || !cm) return
    cm.add({ doc: d.name, page: pg, quote: '', text: ptext })
    setPtext('')
  }
  return (
    <div className="docv">
      {(docs.length > 1 || cm) && <h3 className="sh">{docs.length > 1 ? 'Documents' : 'Document'}{cm && <span className="dhint"><Sep />{d.img ? 'say what to change in the note' : `comment any ${d.pdf ? 'page' : 'paragraph'}`}</span>}</h3>}
      {docs.length > 1 && (
        <div className="doctabs" role="tablist" aria-label="Documents">
          {docs.map((x, n) => {
            const k = cm?.list.filter((c) => c.doc === x.name).length ?? 0
            return <button key={x.path ?? ''} type="button" role="tab" aria-selected={n === at} className={n === at ? 'on' : ''} onClick={() => { setAt(n); setEd(undefined) }}>{x.name}{k > 0 && <b className="dcnt">{k}</b>}</button>
          })}
        </div>
      )}
      {d.img
        ? <button type="button" className="docimg" onClick={() => setBig(true)} aria-label={`Zoom ${d.name}`}><img src={url} alt={d.name} /></button>
        : d.pdf
        ? <iframe className="docpdf" src={url} title={d.name} />
        : cur?.err ? <div className="docerr">Could not load {d.name}: {cur.err}</div>
        : cur?.md !== undefined ? md(readingText(cur.md))
        : <div className="docload">Loading {d.name}…</div>}
      {d.pdf && cm && (
        <div className="dpage">
          {mine.map(card)}
          <div className="dpadd">
            <label className="dpl">Page <input className="inote dpn" type="number" min={1} inputMode="numeric" aria-label="Page" value={page} onChange={(e) => setPage(e.target.value)} /></label>
            <input className="inote f1" placeholder={`Comment on page ${page || 1}`} aria-label="Page comment" value={ptext}
              onChange={(e) => setPtext(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addPage() }} />
            <button type="button" className="btn" disabled={!ptext.trim()} onClick={addPage}>Add comment</button>
          </div>
        </div>
      )}
      {d.img
        ? <button type="button" className="docopen" onClick={() => setBig(true)}>Zoom {d.name}</button>
        : <a className="docopen" href={url} target="_blank" rel="noopener">Open {d.name} in a new tab</a>}
      {big && d.img && url && <ImageViewer src={url} name={d.name} onClose={() => setBig(false)} />}
    </div>
  )
}

// ---- mail (item_224): the thread, newest first, read like a mail client ----
function Linked({ text }: { text: string }) {
  return <>{linkParts(text).map((x, n) => x.href ? <a key={n} href={x.href} target="_blank" rel="noreferrer">{x.text}</a> : <Fragment key={n}>{x.text}</Fragment>)}</>
}

function MailBlocks({ blocks }: { blocks: MailBlock[] }) {
  const out: React.ReactNode[] = []
  for (let n = 0; n < blocks.length; n++) {
    const b = blocks[n]
    if (b.kind === 'li') {
      const items: MailBlock[] = []
      while (blocks[n]?.kind === 'li') items.push(blocks[n++])
      n--
      out.push(<ul key={n}>{items.map((x, k) => <li key={k}><Linked text={x.text} /></li>)}</ul>)
    } else if (b.kind === 'q') out.push(<blockquote key={n}><Linked text={b.text} /></blockquote>)
    else out.push(<p key={n}><Linked text={b.text} /></p>)
  }
  return <>{out}</>
}

function MailBody({ text }: { text: string }) {
  const m = parseMail(text)
  const [open, setOpen] = useState(false)
  return (
    <div className="mbody">
      {m.blocks.length ? <MailBlocks blocks={m.blocks} /> : <p className="sm">(no new text)</p>}
      {m.history.length > 0 && (
        <div className="mhist">
          <button type="button" className="mmore" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Show'} the earlier messages quoted in this mail ({m.history.length})
          </button>
          {open && m.history.map((h, n) => (
            <section key={n} className="mpart">
              <div className="mph"><b>{h.from || 'unknown'}</b>{h.at && <span className="sm">{h.at}</span>}</div>
              <MailBlocks blocks={h.blocks} />
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

const HUES = [210, 160, 30, 280, 340, 100, 250, 0]
const hue = (s: string) => HUES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length]
// Like a mail client: the time today, the day and month otherwise, the year when not this one.
const mailDate = (iso: string) => {
  const d = new Date(iso), now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })
    + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}
const peek = (body: string) => parseMail(body).blocks.map((b) => b.text).join(' ')

export function Thread({ m }: { m: MailState }) {
  const [open, setOpen] = useState<Set<number>>(new Set([0]))
  if (m.error) return <div className="err" role="alert">Thread not readable: {m.error}</div>
  if (!m.thread) return <div className="sm">Reading the thread…</div>
  const msgs = m.thread.messages
  if (!msgs.length) return <div className="sm">The thread is empty.</div>
  const flip = (n: number) => setOpen((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x })
  return (
    <div className="mthread" aria-label="Thread">
      {msgs.map((x, n) => {
        const on = open.has(n)
        const who = x.from || x.address || 'unknown'
        const at = valid(x.at) ? mailDate(x.at) : ''
        return (
          <article key={n} className={`mmsg${on ? ' on' : ''}`}>
            <button type="button" className="mh" aria-expanded={on} onClick={() => flip(n)}>
              <span className="mav" style={{ '--h': hue(who) } as React.CSSProperties} aria-hidden="true">{initials(who)}</span>
              <span className="mwho">
                <span className="mline"><b>{who}</b>{on && x.address && x.address !== who && <span className="maddr">{x.address}</span>}</span>
                {on
                  ? <span className="mto">to {x.to || 'me'}{x.cc && <> · cc {x.cc}</>}</span>
                  : <span className="mpeek">{peek(x.body)}</span>}
              </span>
              <span className="tm">{at}</span>
            </button>
            {on && <MailBody text={x.body} />}
          </article>
        )
      })}
    </div>
  )
}

export function ReplyBox({ m }: { m: MailState }) {
  return (
    <div className="mreply">
      <textarea className="inote mtext" rows={5} placeholder="Reply (saved as an Outlook draft)" aria-label="Reply"
        value={m.text} onChange={(e) => m.setText(e.target.value)} disabled={m.busy} />
      <label className="mall sm"><input type="checkbox" checked={m.all} onChange={(e) => m.setAll(e.target.checked)} disabled={m.busy} /> Reply all</label>
      {m.note && <div className={m.note.ok ? 'ok sm' : 'err'} role={m.note.ok ? 'status' : 'alert'}>{m.note.text}</div>}
    </div>
  )
}

// ---- crow ask cards (item_349, option A): checkbox or radio cards, a note under each pick ----
function Cards({ i }: { i: I }) {
  return <AskCardList q={i.opts.q} choices={i.opts.choices} s={i.cards.v} set={i.cards.update} busy={i.a.busy} />
}

export function AskCardList({ q, choices, s, set, busy }: {
  q?: GateQuestion; choices: GateChoice[]; s: CardState; set: (f: (x: CardState) => CardState) => void; busy: boolean
}) {
  const multi = !!q?.multi
  const card = (key: string, on: boolean, head: ReactNode, pick: () => void, field?: ReactNode) => (
    <div key={key} className={`acard${on ? ' on' : ''}`}>
      <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} className={`opt${on ? ' on' : ''}`} onClick={pick} disabled={busy}>{head}</button>
      {on && field}
    </div>
  )
  return (
    <>
      <h3 className="sh">{multi ? 'Options, pick one or more' : 'Options, pick one'}</h3>
      <div className="opts acards" role={multi ? 'group' : 'radiogroup'} aria-label="Options">
        {choices.map((c, n) => card(c.id, s.picked.includes(c.id),
          <>
            <b>{LETTERS[n]}</b><span className="f1">{c.label}{c.note && <span className="sm"> {c.note}</span>}</span>
            {c.id === q?.recommended && <span className="tag">recommended</span>}
          </>,
          () => set((x) => toggle(x, c.id, multi)),
          <input className="inote" placeholder="Note on this pick (optional)" aria-label={`Note on ${c.label}`} disabled={busy}
            value={s.notes[c.id] ?? ''} onChange={(e) => { const t = e.target.value; set((x) => ({ ...x, notes: { ...x.notes, [c.id]: t } })) }} />,
        ))}
        {q?.other && card('other', s.other,
          <><b>{LETTERS[choices.length]}</b><span className="f1">None of these<span className="sm"> say what instead</span></span></>,
          () => set((x) => toggleOther(x, multi)),
          <input className="inote" placeholder="Your answer" aria-label="Other answer" disabled={busy}
            value={s.otherText} onChange={(e) => { const t = e.target.value; set((x) => ({ ...x, otherText: t })) }} />,
        )}
      </div>
      <h3 className="sh">General note (optional)</h3>
      <input className="inote" placeholder="Anything the asking session should know" aria-label="General note" disabled={busy}
        value={s.note} onChange={(e) => { const t = e.target.value; set((x) => ({ ...x, note: t })) }} />
    </>
  )
}

// The footer line of the cards: "4 picked · 2 notes · general note".
// What a board ask will send: the picks, comment count and the general note.
function BoardSum({ i }: { i: I }) {
  const g = useContext(Gd)
  const touch = useMedia('(pointer: coarse)')
  const parts = i.pick.ready ? summaryOf(i.pick.answer) : [`${touch ? 'Tap' : 'Click'} a frame to pick it`]
  return <span className="asum sm num">{g ? joined(parts) : parts.join(' · ')}</span>
}
function BoardNote({ i }: { i: I }) {
  return <input className="inote" placeholder="General note (optional), sent with the pick" aria-label="General note"
    value={i.pick.v.note} onChange={(e) => i.pick.note(e.target.value)} disabled={i.pick.busy} />
}
function CardSum({ i }: { i: I }) {
  const g = useContext(Gd)
  const parts = summaryOf(i.answer)
  return <span className="asum sm num">{g ? joined(parts) : parts.join(' · ')}</span>
}

// ---- phone sheet: swipe left for the next row, right for the previous ----
function PhoneSheet({ i }: { i: I }) {
  const start = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') i.setOpen(false) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!i.open || (i.held ? !i.wait : !i.picked)) return null
  const n = i.wait ? i.waiting.findIndex((r) => r.id === i.wait!.id) : i.shown.findIndex((r) => r.key === i.picked!.key)
  const total = i.wait ? i.waiting.length : i.shown.length
  const step = i.wait ? i.stepWait : i.step
  return (
    <div className="iscrim" onClick={(e) => { if (e.target === e.currentTarget) i.setOpen(false) }}>
      <div className="isheet" role="dialog" aria-modal="true" aria-labelledby="rt"
        onTouchStart={(e) => { start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
        onTouchEnd={(e) => {
          const s = start.current
          start.current = null
          if (!s) return
          const dx = e.changedTouches[0].clientX - s.x
          const dy = e.changedTouches[0].clientY - s.y
          if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1)
        }}>
        <button type="button" className="handle" aria-label="Close" onClick={() => i.setOpen(false)}><span /></button>
        <div className="pos sm num" aria-label={`Item ${n + 1} of ${total}, swipe for the next`}>{n + 1} / {total}</div>
        <Reader i={i} />
      </div>
    </div>
  )
}

// ---- gundam (item_304, design-system/inbox): text tags, page header, one plate level ----
const Gd = createContext(false)
const tagOf = (t: { tag: string; tone: string }) => ({ 'data-tag': t.tag, 'data-tone': t.tone })
const joined = (xs: ReactNode[]) => xs.map((x, n) => <Fragment key={n}>{n > 0 && <Sep />}{x}</Fragment>)
const TOOL: Record<string, string> = { AskUserQuestion: 'asks a question', Bash: 'asks to run a command', Edit: 'asks to edit a file', Write: 'asks to write a file' }
const human = (why: string) => why.replace(/^asks (\w+)$/, (m, t: string) => TOOL[t] ?? m)
// The tag already says ask, so a waiting session or run starts with its kind.
const gSub = (r: AnswerRow, l: Line) => (r.kind === 'prompt' ? l.sub.slice(1).map(human) : l.sub)
const gVerb = (v: InboxVerb) => (v === 'change' ? 'Ask for changes' : verbLabel(v))

// off: shown but not ready yet (Review answer before any pick).
interface Act { key: string; label: ReactNode; tone?: 'p' | 'x'; run?: () => void; href?: string; off?: boolean }
// At most two visible actions; the rest go behind ⋯ (design system rule).
export function actionsOf(i: I): { main: Act[]; more: Act[] } {
  const p = i.picked
  if (!p) return { main: [], more: [] }
  if (p.kind === 'mail') {
    return {
      main: [{ key: 'draft', label: i.mail.busy ? 'Saving…' : 'Save draft', tone: 'p', run: () => void i.mail.save(), off: !i.mail.text.trim() },
        { key: 'done', label: 'Done', run: () => i.flag(p.item, 'done') }],
      more: [{ key: 'snooze', label: 'Snooze', run: () => i.flag(p.item, 'snooze') }],
    }
  }
  if (i.runActs) return { main: i.runActs.slice(0, 2), more: i.runActs.slice(2) }
  if (p.kind === 'prompt') return { main: [{ key: 'open', label: 'Open', tone: i.prompt.agent ? undefined : 'p', href: workHref(p.item) }], more: [] }
  // ApprovalActs holds the two answers (item_175).
  if (isApproval(p.item)) return { main: [], more: [] }
  const item = i.a.item
  // A board ask (item_392): selecting a card marks the pick, Approve sends it.
  if (i.boards) {
    const open = p.item.state === 'open' && !i.pick.sent
    return {
      main: open ? [{ key: 'approve', label: i.pick.busy ? 'Sending…' : 'Approve', tone: 'p', run: () => void i.pick.approve(), off: !i.pick.ready }] : [],
      more: item && open ? [{ key: 'hide', label: 'Hide', tone: 'x', run: () => i.hide(p.item) }] : [],
    }
  }
  // A crow ask or an AFK decision has no mission: it answers through /api/asks or /api/decisions.
  if (p.item.source === 'ask' && p.item.state !== 'open') return { main: [], more: [] }
  if (!answerable(item, i.a.mission)) return { main: [], more: [] }
  const hide: Act[] = p.item.state === 'open' ? [{ key: 'hide', label: 'Hide', tone: 'x', run: () => i.hide(p.item) }] : []
  // Mockup A: Hide and Review answer side by side under the cards.
  if (i.cardMode) return { main: [...hide, { key: 'review', label: 'Review answer', tone: 'p', run: i.review, off: !ready(i.answer) }], more: [] }
  if (i.docMode) {
    const v = docVerbs(item)
    const n = i.cm.list.length
    const main: Act[] = []
    if (v.approve) main.push({ key: 'approve', label: 'Approve', tone: n ? undefined : 'p', run: () => void i.docSend('approve') })
    if (v.change) main.push({ key: 'change', label: i.a.busy ? 'Sending…' : changeLabel(n, viewerOf(i)), tone: n ? 'p' : undefined, run: () => void i.docSend('change') })
    // 393-A: Request changes, then Approve at the end of the bar.
    if (viewerOf(i)) main.reverse()
    return { main, more: [...(v.reject ? [{ key: 'reject', label: 'Reject', tone: 'x' as const, run: () => void i.docSend('reject') }] : []), ...hide] }
  }
  if (i.planMode) {
    const all: Act[] = item.verbs.map((v, n) => ({ key: v, label: n === 0 && i.a.busy ? 'Sending…' : gVerb(v),
      tone: n === 0 ? 'p' : REJECT.includes(v) ? 'x' : undefined, run: () => void i.planSend(v), off: i.planOff(v) }))
    return { main: all.slice(0, 2), more: [...all.slice(2), ...hide] }
  }
  const pv = i.opts.choices.length ? pickVerb(item.verbs) : undefined
  const lead = (c: GateChoice) => leadOf(i, item, c)
  const all: Act[] = []
  if (pv && i.chosen) {
    const c = i.chosen
    all.push({ key: 'pick', label: i.a.busy ? 'Sending…' : `Pick ${LETTERS[i.opts.choices.indexOf(c)]}`, tone: 'p', run: () => i.a.send(pv, lead(c)) })
  }
  item.verbs.filter((v) => v !== pv).forEach((v) => {
    const first = all.length === 0
    all.push({ key: v, label: first && i.a.busy ? 'Sending…' : gVerb(v), tone: first ? 'p' : REJECT.includes(v) ? 'x' : undefined, run: () => i.a.send(v),
      off: answerOff(i, v) })
  })
  if (viewerOf(i)) {
    // 393-A approval: Request changes then Approve on the bar, the rest behind ⋯.
    const named = (k: string) => VIEW_VERB[k as InboxVerb]
    const ok = all.find((a) => named(a.key) === 'Approve')
    const change = all.find((a) => named(a.key) === 'Request changes')
    const main = [change, ok].filter((a): a is Act => !!a).map((a) => ({ ...a, label: a === ok && i.a.busy ? 'Sending…' : named(a.key)!, tone: a === ok ? 'p' as const : undefined }))
    const rest = all.filter((a) => !main.some((m) => m.key === a.key)).map((a) => ({ ...a, label: named(a.key) ?? a.label, tone: a.key === 'no' ? 'x' as const : a.tone }))
    if (main.length) return { main, more: [...rest, ...hide] }
  }
  return { main: all.slice(0, 2), more: [...all.slice(2), ...hide] }
}
function ActBtn({ a, busy }: { a: Act; busy?: boolean }) {
  const cls = `btn${a.tone ? ` ${a.tone}` : ''}${a.key === 'hide' ? ' hide' : ''}`
  if (a.href) return <Link className={cls} href={a.href}>{a.label}</Link>
  return <button type="button" className={cls} onClick={a.run} disabled={busy || a.off} aria-busy={busy && a.tone === 'p'}>{a.label}</button>
}

function GHead({ i }: { i: I }) {
  return (
    <header className="ihead">
      <h1>Inbox</h1><span className="pc num">I-00</span>
      <span className="isum">{joined([`${i.rows.length} to answer`, `${i.done.length} done`])}</span>
      <Chips i={i} />
      <Link className="rlog" href="/reports">Reports, read only ›</Link>
    </header>
  )
}

function Plate({ title, n, pc, side, children }: { title: string; n: number; pc: string; side?: ReactNode; children: ReactNode }) {
  return (
    <section className="pn ilist" aria-label={title}>
      <div className="ilh"><h2>{title}</h2><span className="n num">{n}</span><span className="pc num">{pc}</span>{side && <span className="side">{side}</span>}</div>
      {children}
    </section>
  )
}

function GList({ i }: { i: I }) {
  const show = (k: InboxKind) => i.filter === 'all' || i.filter === k
  return (
    <div className="icol">
      <Plate title="To answer" n={i.shown.length} pc="I-01" side="Oldest first">
        <div className="alist" data-need>
          {i.shown.map((r) => <Row key={r.key} i={i} r={r} />)}
          {i.shown.length === 0 && <div className="sm empty">Nothing to answer.</div>}
        </div>
      </Plate>
      {show('followup') && (
        <Plate title="Waiting on others" n={i.waiting.length} pc="I-02" side="Most overdue first">
          <div className="alist">{i.waiting.map((r) => <WaitRow key={r.id} i={i} r={r} />)}</div>
          {i.waiting.length === 0 && <div className="sm empty">No follow-up tracked yet.</div>}
        </Plate>
      )}
      {i.done.length > 0 && (
        <Plate title="Done today" n={i.done.length} pc="I-03"><div className="alist">{i.done.map((r) => <DoneRow key={r.id} i={i} r={r} />)}</div></Plate>
      )}
    </div>
  )
}

function GReader({ i, back }: { i: I; back?: () => void }) {
  const [menu, setMenu] = useState(false)
  const start = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!back) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') back() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const p = i.picked
  if (!p) return <section className="pn read"><div className="sm">Inbox is empty.</div></section>
  const l = i.line(p)
  const d = i.design
  const n = i.shown.findIndex((r) => r.key === p.key)
  const { main, more } = actionsOf(i)
  const pager = (
    <div className="rnav">
      <span className="num">{n < 0 ? 'done' : `${n + 1} of ${i.shown.length}`}</span>
      <button type="button" className="btn" aria-label="Previous" onClick={() => i.step(-1)} disabled={n <= 0}>‹</button>
      <button type="button" className="btn" aria-label="Next" onClick={() => i.step(1)} disabled={n >= i.shown.length - 1}>›</button>
    </div>
  )
  const m = p.kind === 'ask' ? i.missions.find((x) => x.id === p.item.mission) : undefined
  const asked = l.at ? [`asked ${l.at}`] : []
  const meta: ReactNode[] = p.kind !== 'ask' ? gSub(p, l)
    : d && isAsk(p.item) && p.item.source === 'ask' ? [p.item.project, ...asked, `1 question, ${d.letters.length} images`]
    : d ? [m ? title(m) : short(p.item.mission), p.item.project, ...(back ? [] : [`${d.letters.length} options`, `${d.scenarios.length} scenario${d.scenarios.length > 1 ? 's' : ''}`]), ...asked]
      : isAsk(p.item) || isAfk(p.item) || isApproval(p.item) ? [...gSub(p, l), ...asked] : [...gSub(p, l), `v${p.item.version}`, p.item.file, ...asked]
  return (
    <section className="pn read" aria-labelledby="rt" aria-live="polite"
      onTouchStart={back && ((e) => { start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } })}
      onTouchEnd={back && ((e) => {
        const s = start.current
        start.current = null
        if (!s) return
        const dx = e.changedTouches[0].clientX - s.x
        const dy = e.changedTouches[0].clientY - s.y
        if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) i.step(dx < 0 ? 1 : -1)
      })}>
      <header className="rh">
        {back && <button type="button" className="back" onClick={back}>‹ Inbox</button>}
        {back && pager}
        <h2 id="rt" className="rt">{headOf(p, l, i.opts.q)}</h2>
        {more.length > 0 && (
          <div className="rmore">
            <button type="button" className="btn" aria-label="More actions" aria-expanded={menu} onClick={() => setMenu((x) => !x)}>⋯</button>
            {menu && <div className="rmenu" role="menu">{more.map((a) => <button key={a.key} type="button" role="menuitem" className={a.tone === 'x' ? 'x' : ''} disabled={a.off} onClick={() => { setMenu(false); if (a.href) navigate(a.href); else a.run?.() }}>{a.label}</button>)}</div>}
          </div>
        )}
      </header>
      {/* item_374 A: no kind tag; project, time and the pager on one quiet line under the title. */}
      <div className="meta">{joined(meta)}{!back && pager}</div>
      {d && i.boards && p.kind === 'ask' ? <>
        {i.opts.q?.summary ? <AskContext q={i.opts.q} /> : p.item.ask.trim() !== l.title.trim() && <div className="body">{p.item.ask}</div>}
        <BoardStage key={p.item.id} r={p.item} d={d} q={i.opts.q} qs={i.opts.q ? [i.opts.q] : undefined} pick={i.pick} phone={!!back}
          report={docsOf(p.item).length > 0 ? <DocView r={p.item} /> : undefined}
          bar={p.item.state === 'open' && !i.pick.sent && main.length > 0 ? <div className="av-send">
            <BoardNote i={i} />
            <div className="btnrow"><BoardSum i={i} />{main.map((a) => <ActBtn key={a.key} a={a} busy={i.pick.busy} />)}</div>
          </div> : undefined} />
      </>
        : d && p.kind === 'ask' ? <GStage key={p.item.id} r={i.a.item ?? p.item} d={d} on={i.chosen?.id ?? d.letters[0]} go={i.setChoice} phone={!!back} /> : <Body i={i} />}
      <div className={`foot${viewerOf(i) && main.length ? ' av-bar' : ''}`}>
        {i.a.error && <div className="err" role="alert">{i.a.error}</div>}
        {i.said && <div className="err" role="alert">{i.said}</div>}
        {i.swapped && !i.a.error && <div className="stale" role="alert"><b>THE LIST CHANGED</b><span className="sm">This row now holds another question. Read it before you answer.</span></div>}
        {i.a.newer && <div className="stale" role="alert"><b>THE MISSION MOVED ON, NOW V{i.a.mission?.version}</b><span className="sm">Your text is kept.</span></div>}
        {p.kind === 'mail' && <ReplyBox m={i.mail} />}
        {p.kind === 'ask' && isApproval(p.item) ? <><ApprovalActs r={i.a.item ?? p.item} a={i.a} seen={i.read} /><GRoute i={i} /></> : viewerOf(i) && main.length > 0 ? <div className="av-send">
          <input className="inote" placeholder="Note (optional), sent with the answer" aria-label="Note"
            value={i.a.text} onChange={(e) => i.a.setText(e.target.value)} disabled={i.a.busy} />
          <div className="btnrow">{main.map((a) => <ActBtn key={a.key} a={a} busy={i.a.busy} />)}</div>
        </div> : <>
        {p.kind === 'ask' && i.a.item && !i.cardMode && !i.boards && (
          <input className="inote" placeholder={i.shots ? ANSWER_HINT : i.docMode ? 'General note (optional)' : 'Change or note (optional)'} aria-label={i.shots ? ANSWER_HINT : i.docMode ? 'General note' : 'Change or note'}
            value={i.a.text} onChange={(e) => i.a.setText(e.target.value)} disabled={i.a.busy} />
        )}
        {!i.boards && (
          <div className="btnrow">
            {i.cardMode && <CardSum i={i} />}
            {main.map((a) => <ActBtn key={a.key} a={a} busy={i.a.busy} />)}
            <GRoute i={i} />
          </div>
        )}
        </>}
      </div>
    </section>
  )
}

function GRoute({ i }: { i: I }) {
  const p = i.picked!
  if (p.kind === 'mail') return <span className="route">Save draft goes to Outlook Drafts. Nothing is sent.</span>
  if (p.kind === 'prompt') return <span className="route">{i.prompt.agent ? `The answer goes to the waiting ${p.item.kind}. Open shows it.` : i.runActs ? runRoute(p.item) : `Opens the waiting ${p.item.kind}.`}</span>
  if (isApproval(p.item)) return <span className="route">{APPROVAL_ROUTE}</span>
  if (i.docMode) return <span className="route">{i.docRoute}</span>
  if (isAsk(p.item)) return <span className="route">The answer goes to the asking session, {askCache(p.item, i.agents) ?? 'kept for crow ask wait if it closed'}.</span>
  if (isAfk(p.item)) return <span className="route">The answer goes to the AFK queue, {p.item.file}.</span>
  const m = i.missions.find((x) => x.id === p.item.mission)
  return <span className="route">The answer goes to {m ? title(m) : short(p.item.mission)}, it resumes.</span>
}

export function Inbox({ snap, refresh }: { snap: Snapshot; refresh: () => Promise<void> }) {
  const i = useInbox(snap, refresh)
  const laptop = useMedia(LAPTOP)
  const inner = useMedia(INNER)
  const g = useTheme() === 'gundam'
  // A design review takes the page on laptop and tablet (board 211-B), next to a slim list of
  // titles; "← Inbox" or Escape brings the full list back until another row is picked.
  const [listFor, setListFor] = useState<string | null>(null)
  const key = i.picked?.key ?? null
  const wide = (laptop || inner) && !!i.design && !i.wait && listFor !== key
  useEffect(() => {
    if (!wide) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setListFor(key) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [wide, key])
  // Another row starts at its top, and its row stays in view in the list. The phone page takes
  // the screen of the list, so it starts at the top as well.
  const shown = i.wait?.id ?? key
  const page = !!g && !inner && i.open && (i.held ? !!i.wait : !!i.picked)
  useEffect(() => {
    document.querySelector('.ibx .read')?.scrollTo(0, 0)
    if (page) document.querySelector('.main')?.scrollTo(0, 0)
    else document.querySelector('.ibx .irow.on')?.scrollIntoView({ block: 'nearest' })
  }, [shown, page])
  if (g) {
    // Gundam (item_304, design-system/inbox): page header with kind chips, list plates and the
    // detail on laptop and fold, the design review inline; the phone opens a detail page.
    const read = (back?: () => void) => i.wait ? <WaitReader i={i} r={i.wait} back={back} /> : <GReader i={i} back={back} />
    return (
      <Gd.Provider value>
        <div className={`desk ibx ib-g ${laptop ? 'lp' : inner ? 'in' : 'ph'}`}>
          {page ? read(() => i.setOpen(false)) : <><GHead i={i} /><GList i={i} />{inner && read()}</>}
        </div>
        {i.sheet && <Sheet c={i.sheet} onClose={() => i.setSheet(null)} />}
      </Gd.Provider>
    )
  }
  return (
    <>
      {wide ? (
        <div className="desk ibx ib-wide"><List i={i} /><Reader i={i} back={() => setListFor(key)} /></div>
      ) : laptop ? (
        <div className="desk ibx ib-lp"><Rail i={i} /><List i={i} /><Reader i={i} /></div>
      ) : inner ? (
        <div className="desk ibx ib-in"><div className="col"><Chips i={i} /><List i={i} /></div><Reader i={i} /></div>
      ) : (
        <div className="desk ibx ib-ph"><Chips i={i} /><List i={i} /><PhoneSheet i={i} /></div>
      )}
      {i.sheet && <Sheet c={i.sheet} onClose={() => i.setSheet(null)} />}
    </>
  )
}
