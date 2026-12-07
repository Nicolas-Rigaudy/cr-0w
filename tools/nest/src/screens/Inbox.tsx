import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError } from '../data/api'
import { answerOf, askDesignOf, designOf, docsOf, doneToday, readingText, type RowDoc, inboxTag, isAskBoards, isDesign, isFyi, kindOf, kindWord, KINDS, type AnswerRow, type Design, type InboxKind } from '../data/inbox'
import { dispatchOf, type Agent, type AskAnswer, type LiveReply, type Mail, type MailThread } from '../data/live'
import { promptOf, useMarkAnswered } from '../data/answered'
import { agentOf } from '../data/deskPanes'
import { agentName, PromptAnswer } from '../ui/PromptAnswer'
import { initials, linkParts, parseMail, type MailBlock } from '../ui/mailText'
import type { GateChoice, GateQuestion, InboxItem, InboxVerb, Mission } from '../data/types'
import { useSource, type Snapshot } from '../data/useData'
import type { WorkItem } from '../data/work'
import { time, title } from '../format'
import { Link } from '../router'
import { Markdown } from './Reports'
import { blocksOf, composeAnswer, docVerbs, HEAD, isHeading, ordered, quoteOf, type DocAction, type DocComment } from '../data/docComments'
import { useDocComments, type DocComments } from '../ui/useDocComments'
import { answerable, answerId, isAfk, isAsk, pickLead, REJECT, useAnswer, verbLabel } from '../ui/answer'
import { useAction } from '../data/useAction'
import { cardsOf, ready, reviewRows, summaryOf, toggle, toggleOther, useCards, type CardState } from '../ui/askCards'
import { Sep } from '../ui/Sep'
import { Sheet, type Confirm } from '../ui/Sheet'
import { useTheme } from '../ui/theme'
import { useMedia } from '../ui/useMedia'
import { ImageViewer } from '../ui/ImageViewer'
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

// Where a waiting work item opens: its mission, the MRs, or the Desk for live work.
export function workHref(w: WorkItem) {
  if (w.kind === 'mission') return `/missions/${encodeURIComponent(w.source.ref)}`
  if (w.kind === 'mr') return '/mrs'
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

function useQuestions(r: InboxItem | undefined) {
  const src = useSource()
  const [qs, setQs] = useState<{ key: string; list: GateQuestion[] }>({ key: '', list: [] })
  const key = !r ? '' : isAsk(r) || isAfk(r) ? r.id : `${r.mission}/v${r.version}`
  useEffect(() => {
    if (!r || key === qs.key) return
    // A crow ask carries its one question; a mission row reads its version's questions.
    const load = isAfk(r) ? src.decisionQuestion?.(r.id).then((q) => (q ? [q] : []))
      : isAsk(r)
      ? src.askQuestion?.(r.id.slice(r.id.indexOf('/') + 1)).then((q) => (q ? [q] : []))
      : src.questions?.(r.mission, r.version)
    if (!load) return
    let live = true
    load.then((list) => { if (live) setQs({ key, list }) }, () => { if (live) setQs({ key, list: [] }) })
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return qs.key === key ? qs.list : []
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
    return id ? rows.find((r) => r.key === id || (r.kind === 'ask' && r.item.id === id))?.key : undefined
  })
  const [open, setOpen] = useState(!!linked)
  const [choice, setChoice] = useState<string | undefined>()
  const shown = filter === 'all' ? rows : rows.filter((r) => kindOf(r) === filter)
  const done = filter === 'all' ? doneToday(inbox, snap.now) : []
  const fyis = inbox.filter(isFyi)
  const count = (k: InboxKind) => rows.filter((r) => kindOf(r) === k).length
  const [sel, setSelRaw] = useState<string | undefined>(linked ?? shown[0]?.key)
  const picked = shown.find((r) => r.key === sel) ?? shown[0]
  const q = picked?.kind === 'ask' ? picked.item : undefined
  const qs = useQuestions(q)
  // A design review offers its option letters (item_211); other rows their version questions.
  const plain = q && isDesign(q) ? designOf(q) : undefined
  const opts: { q?: GateQuestion; choices: GateChoice[] } = plain
    ? { choices: plain.letters.map((l) => ({ id: l, label: plain.label(l) ?? `Option ${l}` })) }
    : q ? optionsOf(qs, q) : { choices: [] }
  // A crow ask with images shows them on the same stage (item_350), answered with its cards.
  const design = plain ?? (q && isAsk(q) && isAskBoards(q) ? askDesignOf(q, opts.choices, opts.q?.recommended) : undefined)
  // Board asks keep the plain send: item_381 rebuilds their stage.
  const a = useAnswer(q, inbox, missions, refresh, design ? undefined : ua)
  const chosen = opts.choices.find((c) => c.id === choice) ?? opts.choices.find((c) => c.id === (opts.q?.recommended ?? design?.recommend)) ?? opts.choices[0]
  // A crow ask with options answers with cards (item_349, option A): nothing preselected,
  // a note per pick, Other, a general note, then a review sheet.
  const cardMode = !!q && isAsk(q) && !plain && opts.choices.length > 0
  const cards = useCards(cardMode ? q!.id : undefined)
  const answer = cardsOf(cards.v, opts.choices, !!design)
  // A doc on a row without options reads with paragraph and page comments (item_351, option A):
  // Approve, Ask for changes or Reject send them numbered, each with its quote.
  const docs = q && !design && !cardMode && opts.choices.length === 0 ? docsOf(q) : []
  const docMode = docs.length > 0 && answerable(a.item, a.mission)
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
        const call = () => act.askAnswer(r.id.slice(r.id.indexOf('/') + 1), c)
        if (!design) {
          void ua.run(answerId(r.id), call, { until: closed(r.id), done: cards.reset })
          return
        }
        try {
          await call()
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) void refresh()
          throw e
        }
        cards.reset()
        await refresh()
      },
    })
  }
  const setSel = (k: string) => { setSelRaw(k); setChoice(undefined) }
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
    run: async () => { void ua.run(answerId(r.id), () => act.inboxHide(r.id), { until: closed(r.id) }) },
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
  const reply = (ag: Agent, call: (id: string) => Promise<LiveReply>) => {
    const pr = promptOf(ag)
    if (!pr) return
    void ua.run(promptId(ag.pid), () => call(pr.id), {
      until: (s) => { const x = dispatchOf(s.sections.dispatch).agents.find((y) => y.pid === ag.pid); return !x || promptOf(x)?.id !== pr.id },
      done: () => mark(ag.pid, pr.id),
    })
  }
  const prompt = {
    agent, busy: !!agent && ua.pending(promptId(agent.pid)), error: agent ? ua.error(promptId(agent.pid)) : '',
    answer: (ag: Agent, key: 'allow' | 'deny') => reply(ag, (id) => act.answer(ag.pid, id, key)),
    ask: (ag: Agent, answers: AskAnswer[]) => reply(ag, (id) => act.ask(ag.pid, id, answers)),
  }
  const said = picked?.kind === 'mail' ? ua.error(mailId(picked.item.id)) : ''
  return { said, prompt, filter, setFilter, rows, shown, done, fyis, count, sel: picked?.key, setSel, picked, q, a, design, opts, chosen, setChoice, cardMode, cards, answer, review, docMode, docRoute, cm, docSend, open, setOpen, step, missions, line, hide, flag, mail, sheet, setSheet }
}
type I = ReturnType<typeof useInbox>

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

function DoneRow({ r }: { r: InboxItem }) {
  const g = useContext(Gd)
  const at = time(r.answered!)
  const how = `${r.state === 'dropped' ? 'hidden' : 'answered'} ${at}`
  return (
    <div className="irow done">
      <span className="ic k-done" {...(g ? tagOf({ tag: 'DONE', tone: 'd' }) : {})}><Icon k="done" /></span>
      <span className="t"><b>{r.ask}</b><span>{g ? <>{how}<Sep />{r.project}</> : `${how} · ${r.project}`}</span></span>
      <span className="tm num">{at}</span>
    </div>
  )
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
          <div className="grp c-q"><span>Waiting on others</span><span className="num">0</span></div>
          <div className="sm empty">No follow-up tracked yet.</div>
        </>
      )}
      {i.done.length > 0 && (
        <>
          <div className="grp c-d"><span>Done today</span><span className="num">{i.done.length}</span></div>
          <div className="alist">{i.done.map((r) => <DoneRow key={r.id} r={r} />)}</div>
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
      <Link className="kind log" href="/reports"><span><b>Reports</b><span className="sm">read-only, {i.fyis.length}</span></span><span className="chev">›</span></Link>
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
function Route({ i }: { i: I }) {
  const p = i.picked!
  if (p.kind === 'mail') return <div className="route">→ Save draft goes to Outlook Drafts · Done and Snooze change the flag · nothing is sent</div>
  if (p.kind === 'prompt') return <div className="route">{i.prompt.agent ? `→ answer goes to the waiting ${p.item.kind} · Open shows it` : `→ opens the waiting ${p.item.kind}`}</div>
  if (i.docMode) return <div className="route">→ {i.docRoute}</div>
  if (isAsk(p.item)) return <div className="route">→ answer goes to the asking session · kept for crow ask wait if it closed</div>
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
  if (p.kind === 'prompt') return <div className="btnrow"><Link className={`btn${i.prompt.agent ? '' : ' p'}`} href={workHref(p.item)}>Open</Link></div>
  const item = i.a.item
  const r = p.item
  if (!answerable(item, i.a.mission)) return null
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
  const pv = i.opts.choices.length ? pickVerb(item.verbs) : undefined
  const lead = (c: GateChoice) => leadOf(i, item, c)
  const letter = (c: GateChoice) => LETTERS[i.opts.choices.indexOf(c)]
  const rest = item.verbs.filter((v) => v !== pv)
  return (
    <>
      <input className="inote" placeholder="Change or note (optional)" aria-label="Change or note"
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
            onClick={() => i.a.send(v)} disabled={i.a.busy} aria-busy={i.a.busy}>{!pv && n === 0 && i.a.busy ? 'Sending…' : verbLabel(v)}</button>
        ))}
        {r.state === 'open' && <button type="button" className="btn x hide" onClick={() => i.hide(r)} disabled={i.a.busy}>Hide</button>}
      </div>
    </>
  )
}

// Doc review (item_351): Approve, Ask for changes with the comment count, Reject. The one with
// the weight is Approve until a comment exists.
const changeLabel = (n: number) => n ? <>Ask for changes<b className="dcnt inb num" aria-label={`${n} comment${n > 1 ? 's' : ''}`}>{n}</b></> : 'Ask for changes'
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

function Reader({ i, back }: { i: I; back?: () => void }) {
  const p = i.picked
  if (!p) return <section className="pn read"><div className="sm">Inbox is empty.</div></section>
  const l = i.line(p)
  const d = i.design
  const meta = d ? [...l.sub, `${d.letters.length} options × ${d.scenarios.length} scenario${d.scenarios.length > 1 ? 's' : ''}`]
    : p.kind === 'ask' && !isAsk(p.item) && !isAfk(p.item) ? [...l.sub, `v${p.item.version}`, p.item.file] : l.sub
  return (
    <section className="pn read" aria-labelledby="rt" aria-live="polite">
      {back && <button type="button" className="btn back" onClick={back}>← Inbox</button>}
      <h2 id="rt" className="rt">{l.title}</h2>
      <div className="meta">{meta.join(' · ')}</div>
      <Body i={i} />
      <div className="foot">
        {i.a.error && <div className="err" role="alert">{i.a.error}</div>}
        {i.said && <div className="err" role="alert">{i.said}</div>}
        {i.a.newer && <div className="stale" role="alert"><b>THE MISSION MOVED ON · NOW V{i.a.mission?.version}</b><span className="sm">Your text is kept.</span></div>}
        <Answer i={i} />
        <Route i={i} />
      </div>
    </section>
  )
}

function Body({ i }: { i: I }) {
  const p = i.picked!
  if (p.kind === 'mail') return <Thread m={i.mail} />
  if (p.kind === 'prompt') return <PromptBody i={i} why={p.item.why} />
  const r = i.a.item ?? p.item
  const { q, choices } = i.opts
  if (i.design) return <><Stage key={r.id} i={i} r={r} d={i.design} /><div className="body">{r.ask}</div>{i.cardMode && <Cards i={i} />}</>
  return (
    <>
      <h3 className="sh">Context</h3>
      <div className="body">{q && q.text !== r.ask ? `${r.ask}\n\n${q.text}` : r.ask}</div>
      <DocView key={r.id} r={r} cm={i.docMode ? i.cm : undefined} />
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
    </>
  )
}

function PromptBody({ i, why }: { i: I; why?: string }) {
  const { agent, busy, error, answer, ask } = i.prompt
  return (
    <>
      <div className="body">{why ?? 'Waiting on you.'}</div>
      {agent && <PromptAnswer a={agent} who={agentName(agent)} busy={busy} onAnswer={(k) => answer(agent, k)} onAsk={(x) => ask(agent, x)} />}
      {error && <div className="err" role="alert">{error}</div>}
    </>
  )
}

// ---- docs (item_354): the row's Markdown and PDF files, read in place ----
// With cm (item_351, option A) a paragraph takes comments: + in the gutter, a numbered mark,
// the card under its paragraph. A PDF takes page comments under the frame.
function DocView({ r, cm }: { r: InboxItem; cm?: DocComments }) {
  const src = useSource()
  const docs = docsOf(r)
  const [at, setAt] = useState(0)
  const d: RowDoc | undefined = docs[at]
  const [text, setText] = useState<{ key: string; md?: string; err?: string }>()
  const [ed, setEd] = useState<{ block?: number; page?: number; id?: number; text: string }>()
  const [on, setOn] = useState<number>()
  const [page, setPage] = useState('1')
  const [ptext, setPtext] = useState('')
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
      <h3 className="sh">{docs.length > 1 ? 'Documents' : 'Document'}{cm && <span className="dhint"><Sep />{d.img ? 'say what to change in the note' : `comment any ${d.pdf ? 'page' : 'paragraph'}`}</span>}</h3>
      {docs.length > 1 && (
        <div className="doctabs" role="tablist" aria-label="Documents">
          {docs.map((x, n) => {
            const k = cm?.list.filter((c) => c.doc === x.name).length ?? 0
            return <button key={x.path ?? ''} type="button" role="tab" aria-selected={n === at} className={n === at ? 'on' : ''} onClick={() => { setAt(n); setEd(undefined) }}>{x.name}{k > 0 && <b className="dcnt">{k}</b>}</button>
          })}
        </div>
      )}
      {d.img
        ? <a className="docimg" href={url} target="_blank" rel="noopener"><img src={url} alt={d.name} /></a>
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
      <a className="docopen" href={url} target="_blank" rel="noopener">Open {d.name} in a new tab</a>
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
          <><b>{LETTERS[choices.length]}</b><span className="f1">Other</span></>,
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
function CardSum({ i }: { i: I }) {
  const g = useContext(Gd)
  const parts = summaryOf(i.answer)
  return <span className="asum sm num">{g ? joined(parts) : parts.join(' · ')}</span>
}

// ---- flip stage (item_211, board 211-B): one option at a time, flip through the letters ----
// The shown board (item_350). A design review shows its pick; an ask's boards keep their own
// view, the pick and the notes live in the ask cards. Images of an ask come from /api/doc.
function useBoard(i: I, r: InboxItem, d: Design) {
  const src = useSource()
  const [scenario, setScenario] = useState(d.scenarios[0] ?? '')
  // The recommended board shows first; it is known once the ask's question has loaded.
  const [view, setView] = useState<string>()
  const ask = !!d.choice
  const on = ask ? view ?? d.recommend ?? d.letters[0] : i.chosen?.id ?? d.letters[0]
  const go = ask ? setView : i.setChoice
  const flip = () => go(d.letters[(d.letters.indexOf(on) + 1) % d.letters.length])
  const url = (l: string) => {
    const f = d.file(l, scenario)
    return !f ? undefined : r.source === 'ask' ? src.docUrl?.(r.id, f) : src.artifact?.(r.mission, f)
  }
  const picked = (l: string) => { const c = d.choice?.(l); return !!c && i.cards.v.picked.includes(c) }
  return { scenario, setScenario, on, go, flip, url, picked }
}

// Zoom opens the board full screen: fit first, 1:1 with a drag to pan (owner, 04/12).
function Stage({ i, r, d }: { i: I; r: InboxItem; d: Design }) {
  const [zoom, setZoom] = useState(false)
  const { scenario, setScenario, on, go, flip, url } = useBoard(i, r, d)
  const img = url(on)
  return (
    <div className="stage">
      {zoom && img && <ImageViewer src={img} name={`Option ${on}${d.label(on) ? `, ${d.label(on)}` : ''}`} onClose={() => setZoom(false)} />}
      <button type="button" className="shot" onClick={flip} aria-label={`Option ${on}${scenario ? `, ${scenario}` : ''}. Flip to the next option`}>
        {img ? <img src={img} alt="" /> : <span className="sm">No image for this option.</span>}
        <b className="lt">{on}</b>
        <span className="hint lp">Click flips</span>
      </button>
      {d.label(on) && (
        <div className="cap">
          <b>{on} · {d.label(on)}</b>{on === d.recommend && <span className="tag">recommended</span>}
          {d.note(on) && <span className="sm">{d.note(on)}</span>}
        </div>
      )}
      <div className="side">
        <button type="button" className="btn zoomb" onClick={() => setZoom(true)} disabled={!img}>Zoom image</button>
        <div className="thumbs" role="radiogroup" aria-label="Options">
          {d.letters.map((l) => (
            <button key={l} type="button" role="radio" aria-checked={l === on} className={`thumb${l === on ? ' on' : ''}`} onClick={() => go(l)}>
              {url(l) && <img src={url(l)} alt="" />}<b>{l}</b>
            </button>
          ))}
          <span className="hint ph">tap image to flip</span>
        </div>
        {d.scenarios.length > 1 && (
          <>
            <h3 className="sh">Scenario</h3>
            <div className="scen">
              {d.scenarios.map((s, n) => (
                <button key={s} type="button" aria-pressed={s === scenario} className={`kind${s === scenario ? ' on' : ''}`} onClick={() => setScenario(s)}>
                  <span className="num">{n + 1}</span><span>{s || 'default'}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ---- phone sheet: swipe left for the next row, right for the previous ----
function PhoneSheet({ i }: { i: I }) {
  const start = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') i.setOpen(false) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!i.open || !i.picked) return null
  const n = i.shown.findIndex((r) => r.key === i.picked!.key)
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
          if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) i.step(dx < 0 ? 1 : -1)
        }}>
        <button type="button" className="handle" aria-label="Close" onClick={() => i.setOpen(false)}><span /></button>
        <div className="pos sm num" aria-label={`Item ${n + 1} of ${i.shown.length}, swipe for the next`}>{n + 1} / {i.shown.length}</div>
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
  if (p.kind === 'prompt') return { main: [{ key: 'open', label: 'Open', tone: i.prompt.agent ? undefined : 'p', href: workHref(p.item) }], more: [] }
  const item = i.a.item
  // A crow ask or an AFK decision has no mission: it answers through /api/asks or /api/decisions.
  if (!answerable(item, i.a.mission)) return { main: [], more: [] }
  const hide: Act[] = p.item.state === 'open' ? [{ key: 'hide', label: 'Hide', tone: 'x', run: () => i.hide(p.item) }] : []
  // Mockup A: Hide and Review answer side by side under the cards.
  if (i.cardMode) return { main: [...hide, { key: 'review', label: 'Review answer', tone: 'p', run: i.review, off: !ready(i.answer) }], more: [] }
  if (i.docMode) {
    const v = docVerbs(item)
    const n = i.cm.list.length
    const main: Act[] = []
    if (v.approve) main.push({ key: 'approve', label: 'Approve', tone: n ? undefined : 'p', run: () => void i.docSend('approve') })
    if (v.change) main.push({ key: 'change', label: i.a.busy ? 'Sending…' : changeLabel(n), tone: n ? 'p' : undefined, run: () => void i.docSend('change') })
    return { main, more: [...(v.reject ? [{ key: 'reject', label: 'Reject', tone: 'x' as const, run: () => void i.docSend('reject') }] : []), ...hide] }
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
    all.push({ key: v, label: first && i.a.busy ? 'Sending…' : gVerb(v), tone: first ? 'p' : REJECT.includes(v) ? 'x' : undefined, run: () => i.a.send(v) })
  })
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
      <Link className="rlog" href="/reports">Reports, read only {i.fyis.length} ›</Link>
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
        <div className="alist">
          {i.shown.map((r) => <Row key={r.key} i={i} r={r} />)}
          {i.shown.length === 0 && <div className="sm empty">Nothing to answer.</div>}
        </div>
      </Plate>
      {show('followup') && <Plate title="Waiting on others" n={0} pc="I-02"><div className="sm empty">No follow-up tracked yet.</div></Plate>}
      {i.done.length > 0 && (
        <Plate title="Done today" n={i.done.length} pc="I-03"><div className="alist">{i.done.map((r) => <DoneRow key={r.id} r={r} />)}</div></Plate>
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
  const t = inboxTag(p)
  const { main, more } = actionsOf(i)
  const m = p.kind === 'ask' ? i.missions.find((x) => x.id === p.item.mission) : undefined
  const asked = l.at ? [`asked ${l.at}`] : []
  const meta: ReactNode[] = p.kind !== 'ask' ? gSub(p, l)
    : d && isAsk(p.item) && p.item.source === 'ask' ? [...gSub(p, l), ...(back ? [] : [`${d.letters.length} boards`]), ...asked]
    : d ? [m ? title(m) : short(p.item.mission), p.item.project, ...(back ? [] : [`${d.letters.length} options`, `${d.scenarios.length} scenario${d.scenarios.length > 1 ? 's' : ''}`]), ...asked]
      : isAsk(p.item) || isAfk(p.item) ? [...gSub(p, l), ...asked] : [...gSub(p, l), `v${p.item.version}`, p.item.file, ...asked]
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
        <div className="rnav">
          <span className="num">{n + 1} of {i.shown.length}</span>
          <button type="button" className="btn" aria-label="Previous" onClick={() => i.step(-1)} disabled={n <= 0}>‹</button>
          <button type="button" className="btn" aria-label="Next" onClick={() => i.step(1)} disabled={n >= i.shown.length - 1}>›</button>
        </div>
        <h2 id="rt" className="rt">{l.title}</h2>
        <span className="ki" {...tagOf(t)} />
        {more.length > 0 && (
          <div className="rmore">
            <button type="button" className="btn" aria-label="More actions" aria-expanded={menu} onClick={() => setMenu((x) => !x)}>⋯</button>
            {menu && <div className="rmenu" role="menu">{more.map((a) => <button key={a.key} type="button" role="menuitem" className={a.tone === 'x' ? 'x' : ''} onClick={() => { setMenu(false); a.run?.() }}>{a.label}</button>)}</div>}
          </div>
        )}
      </header>
      <div className="meta">{joined(meta)}</div>
      {d && p.kind === 'ask' ? <GStage key={p.item.id} i={i} r={i.a.item ?? p.item} d={d} phone={!!back} /> : <Body i={i} />}
      <div className="foot">
        {i.a.error && <div className="err" role="alert">{i.a.error}</div>}
        {i.said && <div className="err" role="alert">{i.said}</div>}
        {i.a.newer && <div className="stale" role="alert"><b>THE MISSION MOVED ON, NOW V{i.a.mission?.version}</b><span className="sm">Your text is kept.</span></div>}
        {p.kind === 'mail' && <ReplyBox m={i.mail} />}
        {p.kind === 'ask' && i.a.item && !i.cardMode && (
          <input className="inote" placeholder={i.docMode ? 'General note (optional)' : 'Change or note (optional)'} aria-label={i.docMode ? 'General note' : 'Change or note'}
            value={i.a.text} onChange={(e) => i.a.setText(e.target.value)} disabled={i.a.busy} />
        )}
        <div className="btnrow">
          {i.cardMode && <CardSum i={i} />}
          {main.map((a) => <ActBtn key={a.key} a={a} busy={i.a.busy} />)}
          <GRoute i={i} />
        </div>
      </div>
    </section>
  )
}

function GRoute({ i }: { i: I }) {
  const p = i.picked!
  if (p.kind === 'mail') return <span className="route">Save draft goes to Outlook Drafts. Nothing is sent.</span>
  if (p.kind === 'prompt') return <span className="route">{i.prompt.agent ? `The answer goes to the waiting ${p.item.kind}. Open shows it.` : `Opens the waiting ${p.item.kind}.`}</span>
  if (i.docMode) return <span className="route">{i.docRoute}</span>
  if (isAsk(p.item)) return <span className="route">The answer goes to the asking session, kept for crow ask wait if it closed.</span>
  if (isAfk(p.item)) return <span className="route">The answer goes to the AFK queue, {p.item.file}.</span>
  const m = i.missions.find((x) => x.id === p.item.mission)
  return <span className="route">The answer goes to {m ? title(m) : short(p.item.mission)}, it resumes.</span>
}

function GStage({ i, r, d, phone }: { i: I; r: InboxItem; d: Design; phone: boolean }) {
  const [zoom, setZoom] = useState(false)
  const { scenario, setScenario, on, go, flip, url, picked } = useBoard(i, r, d)
  const img = url(on)
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : 'Default')
  return (
    <>
    <div className="gstage">
      {zoom && img && <ImageViewer src={img} name={`Option ${on}${d.label(on) ? `, ${d.label(on)}` : ''}`} onClose={() => setZoom(false)} />}
      {d.scenarios.length > 1 && (
        <div className="scw">
          <span className="lb num">scenario</span>
          <div className="seg" role="group" aria-label="Scenario">
            {d.scenarios.map((s, n) => (
              <button key={s} type="button" aria-pressed={s === scenario} className={s === scenario ? 'on' : ''} onClick={() => setScenario(s)}>{n + 1} {cap(s)}</button>
            ))}
          </div>
        </div>
      )}
      {(!phone || d.choice) && <button type="button" className="btn zoomb" onClick={() => setZoom(true)} disabled={!img}>Zoom</button>}
      <button type="button" className="shot" onClick={flip} aria-label={`Option ${on}${scenario ? `, ${scenario}` : ''}. Flip to the next option`}>
        {img ? <img src={img} alt="" /> : <span className="sm">No image for this option.</span>}
        <b className="lt">{on}</b>
        <span className="hint num">{phone ? 'tap flips' : 'click flips'}</span>
      </button>
      <div className="thumbs" role="radiogroup" aria-label="Options">
        {d.letters.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={l === on} className={`thumb${l === on ? ' on' : ''}`} onClick={() => go(l)}>
            <span className="th num"><b>{l}{picked(l) && <span className="pk" aria-label=", picked"> ✓</span>}</b>{!phone && d.label(l) && <span className="tl">{d.label(l)}</span>}</span>
            {!phone && url(l) && <img src={url(l)} alt="" />}
          </button>
        ))}
      </div>
      <div className="cap">
        <b>{on}{d.label(on) ? `, ${d.label(on)}` : ''}</b>{on === d.recommend && <span className="rec">RECOMMENDED</span>}
        {d.note(on) && <span className="sm">{d.note(on)}</span>}
      </div>
    </div>
    {i.cardMode && d.choice && <BoardPick i={i} d={d} on={on} />}
    </>
  )
}

// The pick and the note of the shown board, Other and the general note (item_350). The note
// follows the shown image; a note on a board left unpicked joins the general note.
function BoardPick({ i, d, on }: { i: I; d: Design; on: string }) {
  const c = d.choice?.(on)
  const q = i.opts.q
  const multi = !!q?.multi
  const s = i.cards.v
  const set = i.cards.update
  const busy = i.a.busy
  const mine = !!c && s.picked.includes(c)
  return (
    <div className="bpick">
      {c && (
        <div className="bp1">
          <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={mine} className={`btn${mine ? ' p' : ''}`}
            onClick={() => set((x) => toggle(x, c, multi))} disabled={busy}>{mine ? `Picked ${on}` : `Pick ${on}`}</button>
          <input className="inote" placeholder={`Note on ${on} (optional)`} aria-label={`Note on ${on}`} disabled={busy}
            value={s.notes[c] ?? ''} onChange={(e) => { const t = e.target.value; set((x) => ({ ...x, notes: { ...x.notes, [c]: t } })) }} />
        </div>
      )}
      {q?.other && (
        <div className="bp1">
          <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={s.other} className={`btn${s.other ? ' p' : ''}`}
            onClick={() => set((x) => toggleOther(x, multi))} disabled={busy}>None of these</button>
          {s.other && <input className="inote" placeholder="Your answer" aria-label="Other answer" disabled={busy}
            value={s.otherText} onChange={(e) => { const t = e.target.value; set((x) => ({ ...x, otherText: t })) }} />}
        </div>
      )}
      <input className="inote" placeholder="General note (optional)" aria-label="General note" disabled={busy}
        value={s.note} onChange={(e) => { const t = e.target.value; set((x) => ({ ...x, note: t })) }} />
    </div>
  )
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
  const wide = (laptop || inner) && !!i.design && listFor !== key
  useEffect(() => {
    if (!wide) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setListFor(key) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [wide, key])
  if (g) {
    // Gundam (item_304, design-system/inbox): page header with kind chips, list plates and the
    // detail on laptop and fold, the design review inline; the phone opens a detail page.
    const page = !inner && i.open && !!i.picked
    return (
      <Gd.Provider value>
        <div className={`desk ibx ib-g ${laptop ? 'lp' : inner ? 'in' : 'ph'}`}>
          {page ? <GReader i={i} back={() => i.setOpen(false)} /> : <><GHead i={i} /><GList i={i} />{inner && <GReader i={i} />}</>}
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
