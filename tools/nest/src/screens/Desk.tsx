import { Fragment, useEffect, useRef, useState, type RefObject } from 'react'
import { Reply } from '../ui/Reply'
import { changed, cue, react } from '../hero/roam'
import { deliveryOf, pendingOf, type Delivery, type Pending } from '../data/delivery'
import { useConversation } from '../data/useConversation'
import { DeliveryLine, useDeliveryClock } from '../ui/Delivery'
import { canLand, fixPrompt, landingOf, landText, landWhen, mrPrompt } from '../data/landing'
import { accountsOf, agentNeeds, agentSaid, dispatchOf, projectsOf, resumableOf, type Agent, type AskAnswer, type LiveReply, type Resumable } from '../data/live'
import { useSource, type Snapshot } from '../data/useData'
import { ago, duration, time, title } from '../format'
import type { GateQuestion, InboxVerb, Mission, SectionBody } from '../data/types'
import { clock, spendText, type OpsLane, type OpsQueued, type RunReport } from '../data/ops'
import { budgetPaused, CANCELLABLE, LABEL, missionOfRun, replyable, replyVersion } from '../data/state'
import { RunSignals } from '../ui/RunSignals'
import { DeskHead } from '../ui/DeskHead'
import { keptUrl, Link, navigate, useKeepQuery, useQuery } from '../router'
import { Sheet, type Confirm } from '../ui/Sheet'
import { cancelMission, RITUAL_LABEL, sessionRitual, stopMissionRun, type Ritual } from '../ui/missionSheets'
import { agentName, PromptAnswer } from '../ui/PromptAnswer'
import { promptOf, useMarkAnswered } from '../data/answered'
import { REJECT, useAnswer, verbLabel } from '../ui/answer'
import { allows, promptLine } from '../ui/prompt'
import { enterSubmits, rowsOf } from '../ui/keys'
import { Chat as AgentChat } from './Chat'
import { Deck } from './Mrs'
import { LAPTOP, useMedia } from '../ui/useMedia'
import { PICK_UNIT, SupervisorStrip, useSupervisorView } from '../ui/SupervisorCard'
import { KIND_LABEL, workOf, workWhen, type WorkItem, type WorkLand } from '../data/work'
import { KindIcon, TAG_LABEL, type RowAct } from '../ui/WorkList'
import { stateClass } from '../ui/Glyph'
import { AccountField } from '../ui/AccountField'
import { isCommand } from '../data/butler'
import { setPicked } from '../data/view'
import { deskPick, readPick, savePick } from '../data/deskPick'
import { failedStart,
  PANE_IDS, PANE_TITLE, agentOf, agentUnit, deskTag, itemRef, itemRefs, liveSessionOf, missionMrLinks, mrSummaryOf, paneGroups, panesOf, paneUnits, summaryOf, unitOfAgent,
  type PaneId,
} from '../data/deskPanes'
import { failedOnly, missionUnitOf } from '../data/tabRows'
import { readDraft, useDraft, writeDraft } from '../ui/draft'
import { useAction } from '../data/useAction'
import { Sep } from '../ui/Sep'
import { cacheLine } from '../data/cacheView'
import { Pulse, type Pace } from '../motion/Effects'
import { Wires } from '../motion/Wires'
import { childIdOf, childrenOf } from '../motion/childLinks'
import { motionOn } from '../motion/system'

// Desk layout C (item_295): four deck panes (needs you, moving, queued, done) and a tabbed
// detail, on the live actions of item_170. Every action goes through the confirm sheet,
// then the feed refetches. The butler chat stays folded until asked for.
const MODELS = ['default', 'sonnet', 'opus', 'haiku']
const CORE = 'item_297'
const nameOf = agentName
// setup (item_240): a headless session stuck on a first-run dialog; its Transcript tab answers it.
const said = agentSaid


interface Line { t?: string; tool: string; text: string; says?: boolean }
// Timeline of an agent from what the runs section carries: start, last prompt, recent actions.
function linesOf(a: Agent, now: Date): Line[] {
  const out: Line[] = []
  if (a.started_at) out.push({ t: time(new Date(a.started_at)), tool: 'Start', text: `${a.project} · ${a.account} · ${ago(a.started_at, now)} ago` })
  if (a.last_prompt) out.push({ tool: 'You', text: a.last_prompt })
  const acts = a.recent?.length ? a.recent : a.last_action ? [{ action: a.last_action, ts: '' }] : []
  for (const r of acts) {
    const m = /^([\w-]+):\s*(.*)$/.exec(r.action)
    const tool = m ? m[1] : r.action
    const says = tool.toLowerCase() === 'says'
    out.push({ t: r.ts && !isNaN(Date.parse(r.ts)) ? time(new Date(r.ts)) : undefined, tool: says ? 'Says' : tool, text: m ? m[2] : '', says })
  }
  return out
}

// A Tell it message carries its pending send and delivery state.
interface Msg { me?: boolean; text: string; f?: boolean; p?: Pending; state?: Delivery; k?: number }
type Form = 'run' | 'session' | null
export type Tab = 'overview' | 'transcript' | 'timeline' | 'files'
const TABS: [Tab, string][] = [['overview', 'Overview'], ['transcript', 'Transcript'], ['timeline', 'Timeline'], ['files', 'Files']]
type Mode = 'now' | 'background' | 'afk'
const MODES: [Mode, string][] = [['now', 'Now'], ['background', 'Background'], ['afk', 'AFK batch']]
type Focus = PaneId | 'detail'
// One action of the detail: its label and its look.
// `busy` is its pending label while its call runs (item_377).
interface Act { label: string; run: () => void; p?: boolean; x?: boolean; busy?: string }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 4).join('-')

// The ops queue (item_439): starts of held missions and refused launches for the Blocked pane.
// Read on mount, when the held missions change, and at the Ops screen's pace; empty on a core
// without it, so held rows show their reason alone. Today's lanes feed the detail header (item_503).
interface Forecast { queue: OpsQueued[]; lanes: OpsLane[] }
function useForecast(key: string): Forecast {
  const src = useSource()
  const [ops, setOps] = useState<Forecast>({ queue: [], lanes: [] })
  useEffect(() => {
    let on = true
    const load = () => src.ops('').then((o) => { if (on) setOps({ queue: o.queue ?? [], lanes: o.lanes ?? [] }) }, () => {})
    void load()
    const t = src.poll ? setInterval(() => { if (!document.hidden) void load() }, Math.max(src.poll, 30_000)) : undefined
    return () => { on = false; clearInterval(t) }
  }, [src, key])
  return ops
}

function useDesk(snap: Snapshot, refresh: () => Promise<void>) {
  const src = useSource()
  const act = src.actions
  const { slots, agents, finished = [] } = dispatchOf(snap.sections.dispatch)
  const resumable = resumableOf(snap.sections.sessions)
  const projects = projectsOf(snap.sections.projects)
  const accounts = accountsOf(snap.sections.accounts)
  const q = new URLSearchParams(location.search)

  const [sheet, setSheet] = useState<Confirm | null>(null)
  const [log, setLog] = useState<Msg[]>([])
  const seq = useRef(0)
  // Home links open a unit directly: /desk?pid=N (&tell=1 opens the reply box, &tab=transcript a tab).
  // Otherwise the last pick of this device (item_210): Desk remounts on every tab change.
  const [sel, setSel] = useState<number | null>(() => Number(q.get('pid')) || readPick())
  useEffect(() => { if (sel != null) savePick(sel) }, [sel])
  const [uid, setUid] = useState<string | null>(() => q.get('unit'))
  // /desk?mission=<id> (old /missions/<id> and /ops?mission= links, item_292) opens that mission.
  const [askedMission] = useState(() => (q.get('unit') ? null : q.get('mission')))
  // /desk?failed=1 (the Desk badge) lists only the failed rows until Show all.
  // useQuery re-renders the Desk when only the query changes (badge tap while on Desk).
  useQuery()
  const failedView = q.get('failed') === '1'
  const [tell, setTell] = useState(() => q.get('tell') === '1')
  const [tab, setTab] = useState<Tab | null>(() => (TABS.some(([t]) => t === q.get('tab')) ? (q.get('tab') as Tab) : null))
  // Phone: the detail is its own page, open on a ?pid= link or a tap.
  const [page, setPage] = useState(() => !!q.get('pid') || !!askedMission)
  // The pane picked by hand stays in the query, so a reload keeps the phone tab.
  const [focusSet, setFocus] = useState<Focus | null>(() => PANE_IDS.find((id) => id === q.get('pane')) ?? null)
  useKeepQuery({ pid: page ? sel : null, unit: uid, mission: uid ? null : askedMission, tab, pane: focusSet === 'detail' ? null : focusSet })
  const [text, setText] = useDraft(`desk.tell.${sel ?? ''}`)
  // ?new=run|session&project=<name> opens that form for the project (project page, item_222).
  const asked = q.get('new') === 'run' || q.get('new') === 'session' ? (q.get('new') as Form) : null
  const [form, setForm] = useState<Form>(asked)
  const [mode, setMode] = useState<Mode>('now')
  const [task, setTask] = useDraft('desk.task')
  const [run, setRun] = useState({ project: asked === 'run' ? q.get('project') ?? '' : '', label: '', model: 'default', account: '', prompt: '' })
  const [start, setStart] = useState({ project: asked === 'session' ? q.get('project') ?? '' : '', account: '', prompt: '' })
  const [folded, setFolded] = useState(true)
  // tmux session of a session just started here: its detail opens once a poll shows it (item_188).
  const [opening, setOpening] = useState<string | null>(null)

  // The work feed (item_202) fills the panes; null on a core without it (live agents stand in).
  const work = workOf(snap.sections.work)
  const queue = snap.missions.filter((m) => m.state === 'queued' || m.state === 'preflight')
  const [requeued, setRequeued] = useState(0) // a Retry or Dismiss of a failed start reads the queue again
  const { queue: forecast, lanes } = useForecast(`${queue.filter((m) => m.held).map((m) => m.id).join(' ')}|${requeued}`)
  const panes = panesOf(work, agents, queue, finished, forecast)
  const shown = failedView ? failedOnly(panes) : panes
  const units = PANE_IDS.flatMap((id) => panes[id])
  const linked = askedMission ? missionUnitOf(units, askedMission) : undefined
  useEffect(() => { if (linked && !uid) setUid(linked.id) }, [linked, uid])
  const paneOf = (w: WorkItem) => PANE_IDS.find((id) => panes[id].includes(w))
  const picked = deskPick(agents, work, sel)
  const pickedUnit = picked ? unitOfAgent(panes, picked) ?? agentUnit(picked) : undefined
  const unit: WorkItem | undefined = units.find((w) => w.id === uid) ?? linked ?? pickedUnit ?? panes.needs[0] ?? panes.moving[0] ?? units[0]
  // A linked mission acts through its live session (item_472): Message, Pause, Wrap and the tell box.
  const agentFor = (w: WorkItem) => agentOf(w, agents) ?? (w.kind === 'mission' ? liveSessionOf(w.source.ref, work, agents) : undefined)
  const agent = unit && agentFor(unit)
  const focus: Focus = focusSet ?? (unit && paneOf(unit)) ?? 'needs'
  // The tag carries the registry id child_send takes (item_449).
  const childId = unit && childIdOf(unit, childrenOf(snap.sections.children?.data), agent?.session_id ?? undefined)
  setPicked('desk', unit && `${unit.kind} ${unit.title} in ${unit.project} (pane ${paneOf(unit) ?? 'none'}, state ${unit.state}${childId ? `, child ${childId}` : ''})`)

  // A confirm closes its sheet at the click (item_377): the "me" line shows at once, the call
  // runs behind under its pending id and the button that opened it reads pending. The reply
  // lands in the chat; a refusal shows there and inline under the detail actions of its unit.
  const mark = useMarkAnswered()
  const ua = useAction<null>(null, refresh)
  const [said, setSaid] = useState<{ text: string; at: string } | null>(null)
  const wrap = (id: string, me: string, call: (account?: string) => Promise<Pick<LiveReply, 'ok' | 'action' | 'target' | 'message'>>, done?: () => void) => async (account?: string) => {
    const at = unit?.id
    setLog((l) => [...l, { me: true, text: me }])
    if (at && said?.at === at) setSaid(null)
    const ok = await ua.run(id, async () => {
      const r = await call(account)
      if (r.ok) setLog((l) => [...l, { text: r.message || `${r.action} ${r.target}` }])
      return r
    }, { done })
    if (!ok) {
      const text = ua.error(id)
      setLog((l) => [...l, { text, f: true }])
      if (at) setSaid({ text, at })
    }
  }
  // Busy label of an action id while its call runs, '' otherwise.
  const busyOf = (id: string, label: string) => (ua.pending(id) ? label : '')
  const where = (a: Agent) => `${a.project} (${a.account})`
  const tgt = (a: Agent): Array<[string, string]> => [['session', nameOf(a)], ['account', a.account], ['pid', String(a.pid)]]

  // A message typed into a session shows "sending…" in the chat until its transcript
  // carries the turn (item_208). The tail read before the send is the baseline.
  // The line shows at the click; the send runs behind and the line turns "not delivered"
  // with Retry on a refusal, the draft back in the box.
  const tellIt = (a: Agent, t: string) => {
    const id = `send:${a.pid}`
    if (ua.pending(id)) return
    const at = unit?.id
    const k = ++seq.current
    setLog((l) => [...l.filter((m) => m.p?.pid !== a.pid || m.p.text !== t || m.state !== 'failed'), { me: true, text: `Tell ${nameOf(a)}: ${t}`, k }])
    const put = (m: Partial<Msg>) => setLog((l) => l.map((x) => (x.k === k ? { ...x, ...m } : x)))
    void ua.run(id, async () => {
      const before = await src.conversation({ pid: a.pid }, { tail: 50 }).then((r) => r.entries, () => [])
      const r = await act.send(a.pid, t)
      if (r.ok) put({ p: pendingOf(a.pid, t, before, Date.now()), state: 'sending' })
      return r
    }).then((ok) => {
      if (ok) return
      put({ p: pendingOf(a.pid, t, [], Date.now()), state: 'failed' })
      const key = `desk.tell.${a.pid}`
      if (!readDraft(key)) { if (sel === a.pid) setText(t); else writeDraft(key, t) }
      if (at) setSaid({ text: ua.error(id), at })
    })
  }
  const settle = (p: Pending, state: Delivery) => setLog((l) => l.map((m) => (m.p === p ? { ...m, state } : m)))
  const retell = (p: Pending) => {
    const a = agents.find((x) => x.pid === p.pid)
    if (!a) return setLog((l) => [...l, { text: 'That session is gone.', f: true }])
    tellIt(a, p.text)
  }
  const send = (a: Agent) => setSheet({
    title: 'Send to session', lead: `Type this answer into ${where(a)} and press enter:`, quote: text, target: tgt(a),
    note: 'Lands in the open window, like typing it yourself.', ok: 'Send',
    run: async () => { tellIt(a, text); setText(''); setTell(false) },
  })
  const pause = (a: Agent) => setSheet({
    title: 'Pause session', lead: `Interrupt the current turn of ${where(a)} (Escape in its window).`, target: tgt(a),
    note: 'The session stays open and waits for you.', ok: 'Pause', run: wrap(`pause:${a.pid}`, `Pause ${nameOf(a)}`, () => act.interrupt(a.pid)),
  })
  const ritual = (a: Agent, r: Ritual) => setSheet(sessionRitual({
    ritual: r, name: nameOf(a), where: where(a), target: tgt(a),
    run: wrap(`${r}:${a.pid}`, `/${r} ${nameOf(a)}`, () => act.send(a.pid, `/${r}`)),
  }))
  const stop = (a: Agent) => {
    const m = a.kind === 'run' && a.run_id ? missionOfRun(snap.missions, a.run_id) : undefined
    if (m) {
      setSheet(stopMissionRun({
        mission: m, run: a.run_id!, name: nameOf(a), act, refresh: () => void refresh(),
        done: (what) => {
          setLog((l) => [...l, what === 'cancelled'
            ? { me: true, text: `Stop ${nameOf(a)} and cancel the mission` }
            : { me: true, text: `Restart ${nameOf(a)}` }, { text: what === 'cancelled' ? `${title(m)} cancelled.` : `${title(m)}: run stopped, the next tick starts a new one.` }])
          setSel(null)
        },
      }))
      return
    }
    stopPlain(a)
  }
  const stopPlain = (a: Agent) => setSheet(a.kind === 'run' && a.run_id
    ? {
      title: 'Stop run', lead: `Stop the run ${nameOf(a)} of ${a.project}.`, target: [['run', a.run_id], ['project', a.project], ['account', a.account]],
      note: 'Tap again to confirm. Its commits stay on the run branch.', ok: 'Tap again to stop', danger: true,
      run: wrap(`stop:${a.pid}`, `Stop ${nameOf(a)}`, () => act.stopRun(a.run_id!), () => setSel(null)),
    }
    : {
      title: 'Stop session', lead: `End the claude session of ${a.project} (SIGTERM).`, target: tgt(a),
      note: 'Tap again to confirm. The window closes; the conversation can be resumed.', ok: 'Tap again to stop', danger: true,
      run: wrap(`stop:${a.pid}`, `Stop ${nameOf(a)}`, () => act.stop(a.pid), () => setSel(null)),
    })
  // Done on an idle session (item_376): close it; the core keeps it in Done for a day.
  const finish = (a: Agent) => setSheet({
    title: 'Done', lead: `Close ${where(a)} and file it in Done.`, target: tgt(a),
    note: 'The window closes; the conversation can be resumed.', ok: 'Close and file done',
    run: wrap(`stop:${a.pid}`, `Done ${nameOf(a)}`, () => act.stop(a.pid), () => setSel(null)),
  })
  const dispatch = () => setSheet({
    title: 'Start a run', lead: 'Opens a new run on a free allowed account. Nothing is pushed.', quote: run.prompt,
    target: [['project', run.project], ['label', run.label], ['model', run.model], ['account', run.account || 'auto'], ['slots', `${slots.busy} of ${slots.max} busy`]],
    note: 'The prompt above is sent as written.', ok: 'Start run',
    run: wrap('dispatch', `/dispatch ${run.project} ${run.label}`, () => act.dispatch({ project: run.project, label: run.label, prompt: run.prompt, model: run.model === 'default' ? undefined : run.model, account: run.account || undefined }),
      () => { setRun({ project: '', label: '', model: 'default', account: '', prompt: '' }); setForm(null) }),
  })
  const open = () => setSheet({
    title: 'New session', lead: `Starts a claude session on ${start.project} inside Nest, no desktop terminal. Its detail opens once it shows up.`, quote: start.prompt || undefined,
    target: [['project', start.project], ['account', start.account || 'auto']],
    note: (start.account ? 'Opens a second session if that account already has one.' : 'Auto picks a free account; fails when none is.') + ' Its Transcript tab shows the session screen.', ok: 'Start session',
    run: wrap('open', `/session ${start.project}`, async () => {
      const r = await act.start({ project: start.project, account: start.account || undefined, prompt: start.prompt || undefined })
      if (r.tmux) setOpening(r.tmux)
      return r
    }, () => { setStart({ project: '', account: '', prompt: '' }); setForm(null) }),
  })
  const resume = (r: Resumable) => setSheet({
    title: 'Resume session', lead: `Reopens the conversation of ${r.project} inside Nest, no desktop terminal. Its detail opens once it shows up.`,
    target: [['project', r.project], ['account', r.account], ['id', r.conversation_id.slice(0, 8)]],
    note: 'Same conversation, on its own account unless you pick another.', ok: 'Resume', pick: { from: r.account },
    run: wrap(`resume:${r.conversation_id}`, `Resume ${r.project}`, async (account) => {
      const res = await act.resume(r.conversation_id, account || r.account)
      if (res.tmux) setOpening(res.tmux)
      return res
    }),
  })
  const cancel = (m: Mission) => setSheet(cancelMission({
    mission: m, act, refresh: () => void refresh(),
    done: () => setLog((l) => [...l, { me: true, text: `Cancel ${title(m)}` }, { text: `${title(m)} cancelled.` }]),
  }))

  // Picking a unit opens its detail (a page on the phone): the chat for a live agent, else Overview.
  const choose = (w: WorkItem) => {
    setUid(w.id)
    const a = agentOf(w, agents)
    if (a) setSel(a.pid)
    setTell(false)
    setTab(null)
    setPage(true)
  }
  const pick = (a: Agent, talk = false) => {
    setUid(agentUnit(a).id)
    setSel(a.pid)
    setTell(talk)
    setTab(talk ? 'overview' : null)
    setPage(true)
  }
  const fresh = opening ? agents.find((a) => a.tmux === opening) : undefined
  useEffect(() => {
    if (!fresh) return
    setOpening(null)
    pick(fresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh?.pid])

  // A prompt answer is one tap: the card already shows the exact command (item_174). Allow
  // sends that text back: a work approval is allowed only on it (item_462).
  const answer = (a: Agent, key: 'allow' | 'deny') => {
    const p = a.prompt
    if (!p) return
    void wrap(`answer:${a.pid}`, `${key === 'allow' ? 'Allow once' : 'Deny'} ${nameOf(a)}: ${p.tool} ${p.detail}`,
      () => act.answer(a.pid, p.id, key, key === 'allow' ? p.detail : undefined), () => mark(a.pid, p.id))()
  }
  // An AskUserQuestion answer sends every step at once (item_193).
  const answerAsk = (a: Agent, answers: AskAnswer[]) => {
    const p = a.prompt
    if (!p) return
    void wrap(`answer:${a.pid}`, `Answer ${nameOf(a)}`, () => act.ask(a.pid, p.id, answers), () => mark(a.pid, p.id))()
  }
  const asking = !!agent && ua.pending(`answer:${agent.pid}`)
  const retry = (w: WorkItem) => {
    const f = finished.find((x) => x.run_id === w.source.ref)
    setSheet({
      title: 'Retry run', lead: `Start ${w.title} of ${w.project} again on the same prompt.`,
      target: [['run', w.source.ref], ['project', w.project], ['account', f?.account || 'same'], ['slots', `${slots.busy} of ${slots.max} busy`]],
      note: 'A new run with its own worktree. Nothing is pushed.', ok: 'Retry', pick: { from: f?.account || undefined },
      run: wrap(`retry:${w.source.ref}`, `Retry ${w.title}`, (account) => act.retryRun(w.source.ref, account)),
    })
  }
  // A failed run the owner gives up on: out of needs, kept in history. A failed daily start stays queued for its next day.
  const dismiss = (w: WorkItem) => { void wrap(`dismiss:${w.source.ref}`, `Dismiss ${w.title}`, () => (failedStart(w) ? act.queueDismiss(w.source.ref) : act.dismissRun(w.source.ref)), () => setRequeued((n) => n + 1))() }
  // Work its budget cut before it delivered (item_486): a mission of its own, else the run, a linked mission's last one included.
  const cutRun = (w: WorkItem) => (w.kind === 'run' ? w : (work ?? []).find((x) => x.kind === 'run' && x.state === 'paused' && x.mission === w.source.ref))
  const goOn = (w: WorkItem, ref: string, m?: Mission) => setSheet({
    title: 'Continue', lead: `Continue ${w.title} of ${w.project} where its budget stopped it.`,
    target: [[m ? 'mission' : 'run', ref], ['project', w.project], ...(m ? [['budget', `$${2 * m.budget.budget_usd}, up from $${m.budget.budget_usd}`] as [string, string]] : []), ['slots', `${slots.busy} of ${slots.max} busy`]],
    note: 'The next run gets twice the budget, once. Nothing is pushed.', ok: 'Continue',
    run: wrap(`continue:${w.id}`, `Continue ${w.title}`, () => (m ? act.missionContinue(ref).then(() => ({ ok: true, action: 'continue', target: w.title, message: '' })) : act.continueRun(ref))),
  })
  // Keep local (item_391): the commits stay on the machine and the run files done "kept local".
  const keepLocal = (w: WorkItem) => { void wrap(`dismiss:${w.source.ref}`, `Keep ${w.title} local`, () => act.dismissRun(w.source.ref))() }
  // item_391: a finished run whose commits are not on its remote. The sheet lists every commit the push sends.
  const pushSheet = (w: WorkItem): Confirm => ({
    title: 'Push', ...pushText(w), ok: 'Push',
    run: wrap(`push:${w.source.ref}`, `Push ${w.title}`, () => act.pushRun(w.source.ref)),
  })
  const push = (w: WorkItem) => setSheet(pushSheet(w))
  // item_499: a finished personal run lands on main in one confirmed tap; the sheet lists every
  // commit that reaches main. Retry landing opens the same sheet.
  const land = (w: WorkItem) => setSheet({
    title: w.land?.state === 'stopped' ? 'Retry landing' : 'Land on main', ...landText(w), ok: 'Land on main',
    run: wrap(`land:${w.source.ref}`, `Land ${w.title}`, () => act.landRun(w.source.ref)),
  })
  // Keep on branch: the commits stay on the branch and the run files done.
  const keepBranch = (w: WorkItem) => { void wrap(`dismiss:${w.source.ref}`, `Keep ${w.title} on ${w.land?.branch}`, () => act.dismissRun(w.source.ref))() }
  // A repo session in the run's worktree: fix a stopped landing, or open the MR of a work run.
  const session = (w: WorkItem, key: string, label: string, prompt: string) => {
    void wrap(`${key}:${w.source.ref}`, `${label} ${w.title}`, () => act.start({ project: w.project, prompt }))()
  }
  // Several personal runs wait on a push: one sheet lists them all, then pushes them one by one.
  const pushAll = (ws: WorkItem[]) => {
    const n = ws.reduce((k, w) => k + (w.push!.commits?.length || w.push!.unpushed), 0)
    setSheet({
      title: 'Push all', lead: `Push ${ws.length} runs to their remotes.`,
      quote: ws.map((w) => [`${w.project} · ${w.push!.branch} → ${w.push!.remote}`, ...(w.push!.commits ?? []).map((c) => `  ${c}`)].join('\n')).join('\n'),
      target: [['runs', String(ws.length)], ['commits', String(n)]],
      note: 'One push per run, in this order. A refused push stops the rest.', ok: 'Push all',
      run: async () => {
        for (const w of ws) {
          const r = await act.pushRun(w.source.ref)
          setLog((l) => [...l, { text: r.message || `${r.action} ${r.target}` }])
        }
      },
    })
  }
  const allow = (a: Agent) => {
    const p = a.prompt!
    setSheet({
      title: 'Allow once', lead: `${nameOf(a)} asks to run ${p.tool}${p.description ? `: ${p.description}` : ''}.`, quote: p.detail,
      target: [['session', nameOf(a)], ['project', a.project], ['account', a.account], ...(p.agent_origin ? [['asked by', `agent ${p.agent_origin}`] as [string, string]] : [])],
      note: p.work_approval ? `Work repo ${p.work_approval}: allows exactly this text, once.` : 'Same as Allow once in its window.', ok: 'Allow once',
      run: wrap(`answer:${a.pid}`, `Allow once ${nameOf(a)}: ${p.tool} ${p.detail}`, () => act.answer(a.pid, p.id, 'allow', p.detail), () => mark(a.pid, p.id)),
    })
  }
  const missionOf = (w: WorkItem) => snap.missions.find((m) => m.id === (w.kind === 'mission' ? w.source.ref : w.mission))
  // The main action of a unit (item_246): Retry a failed run, Continue work its budget cut, open an MR or a main pipeline (item_456), allow or answer a session.
  const rowAct = (w: WorkItem): RowAct | undefined => {
    if (w.kind === 'run' && w.state === 'needs' && w.land) return !canLand(w.land) && w.land.state !== 'landing' ? undefined : { label: w.land.state === 'stopped' ? 'Retry landing' : 'Land on main', run: () => land(w) }
    if (w.kind === 'run' && w.state === 'needs' && w.push?.allowed) return { label: 'Push', run: () => push(w) }
    if (w.kind === 'run' && w.state === 'needs' && w.open_mr) return { label: 'Open MR', run: () => session(w, 'mr', 'Open MR for', mrPrompt(w)) }
    if (failedStart(w)) return { label: 'Retry', run: () => { void wrap(`retry:${w.source.ref}`, `Retry ${w.title}`, () => act.queueRetry(w.source.ref), () => setRequeued((n) => n + 1))() } }
    if (w.kind === 'run' && w.state === 'failed' && finished.some((x) => x.run_id === w.source.ref)) return { label: 'Retry', run: () => retry(w) }
    if (w.state === 'paused') {
      const m = w.kind === 'mission' ? missionOf(w) : undefined
      if (m && budgetPaused(m)) return { label: 'Continue', run: () => goOn(w, m.id, m) }
      const cut = cutRun(w)
      if (cut) return { label: 'Continue', run: () => goOn(w, cut.source.ref) }
    }
    if (w.kind === 'mr') return { label: openLabel(w), run: () => window.open(w.source.ref, '_blank', 'noopener') }
    if (w.kind === 'session' && w.state === 'needs') {
      const a = agents.find((x) => String(x.pid) === w.source.ref)
      if (!a) return undefined
      const ap = promptOf(a)
      if (ap && allows(ap)) return { label: 'Allow', run: () => allow(a) }
      return { label: 'Answer', run: () => pick(a, !ap) }
    }
    if (w.kind === 'mission' && w.state === 'needs') {
      // A linked session waiting on a tool is allowed from the mission row (item_472).
      const a = /^session:/.test(w.why ?? '') ? liveSessionOf(w.source.ref, work, agents) : undefined
      const ap = a && promptOf(a)
      if (a && ap && allows(ap)) return { label: 'Allow', run: () => allow(a) }
      return { label: 'Answer', run: () => setTab('transcript') }
    }
    if (w.kind === 'session' && w.state === 'idle') {
      const a = agents.find((x) => String(x.pid) === w.source.ref)
      if (a) return { label: 'Done', run: () => finish(a) }
    }
    return undefined
  }
  // Every action of a unit, main one first.
  const actsOf = (w: WorkItem): Act[] => {
    const out: Act[] = []
    const main = rowAct(w)
    const a = agentFor(w)
    const mainBusy = !main ? '' : main.label === 'Retry' ? busyOf(`retry:${w.source.ref}`, 'Retrying…')
      : main.label === 'Done' && a ? busyOf(`stop:${a.pid}`, 'Closing…')
        : main.label === 'Allow' && a ? busyOf(`answer:${a.pid}`, 'Allowing…')
          : main.label === 'Push' ? busyOf(`push:${w.source.ref}`, 'Pushing…')
            : w.land ? (w.land.state === 'landing' ? 'Landing…' : busyOf(`land:${w.source.ref}`, 'Landing…'))
              : main.label === 'Continue' ? busyOf(`continue:${w.id}`, 'Continuing…')
                : main.label === 'Open MR' ? busyOf(`mr:${w.source.ref}`, 'Opening…') : ''
    if (main) out.push({ ...main, p: true, busy: mainBusy })
    if (main?.label === 'Retry') out.push({ label: 'Dismiss', run: () => dismiss(w), busy: busyOf(`dismiss:${w.source.ref}`, 'Dismissing…') })
    if (w.kind === 'run' && w.state === 'paused') out.push({ label: 'Cancel', x: true, run: () => dismiss(w), busy: busyOf(`dismiss:${w.source.ref}`, 'Cancelling…') })
    if (w.kind === 'run' && w.state === 'needs' && w.push) out.push({ label: 'Keep local', run: () => keepLocal(w), busy: busyOf(`dismiss:${w.source.ref}`, 'Keeping…') })
    if (w.kind === 'run' && w.state === 'needs' && w.land?.state === 'stopped') {
      out.push({ label: 'Fix in a session', run: () => session(w, 'fix', 'Fix the landing of', fixPrompt(w)), busy: busyOf(`fix:${w.source.ref}`, 'Opening…') })
    }
    if (w.kind === 'run' && w.state === 'needs' && w.land?.state === 'unclear') {
      out.push({ label: 'Dismiss', run: () => dismiss(w), busy: busyOf(`dismiss:${w.source.ref}`, 'Dismissing…') })
    } else if (w.kind === 'run' && (w.state === 'needs' || w.land?.auto) && w.land && w.land.state !== 'landing') { // also takes a waiting tap back, stops an automatic landing
      out.push({ label: 'Keep on branch', run: () => keepBranch(w), busy: busyOf(`dismiss:${w.source.ref}`, 'Keeping…') })
    }
    if (a) {
      if (a.kind === 'session') {
        out.push({ label: 'Message', run: () => { setTab('overview'); setTell(!tell) }, busy: busyOf(`send:${a.pid}`, 'Sending…') })
        out.push({ label: 'Pause', run: () => pause(a), busy: busyOf(`pause:${a.pid}`, 'Pausing…') })
        out.push({ label: RITUAL_LABEL.wrap, run: () => ritual(a, 'wrap'), busy: busyOf(`wrap:${a.pid}`, 'Wrapping…') })
        out.push({ label: RITUAL_LABEL.clear, x: true, run: () => ritual(a, 'clear'), busy: busyOf(`clear:${a.pid}`, 'Clearing…') })
      }
      out.push({ label: 'Stop', x: true, run: () => stop(a), busy: busyOf(`stop:${a.pid}`, 'Stopping…') })
    }
    if (w.kind === 'parked') {
      const r = resumable.find((x) => x.conversation_id === w.source.ref)
      if (r) out.push({ label: 'Resume', p: !main, run: () => resume(r), busy: busyOf(`resume:${r.conversation_id}`, 'Resuming…') })
    }
    const m = missionOf(w)
    if (m) {
      const rid = lastRunOf(m, w, work)
      if (rid) out.push({ label: 'Open mission', run: () => navigate(`/ops?run=${encodeURIComponent(rid)}`) })
      if (!a && CANCELLABLE.includes(m.state)) out.push({ label: 'Cancel', x: true, run: () => cancel(m) })
    }
    return out.filter((x, i) => out.findIndex((y) => y.label === x.label) === i)
  }

  // Launcher: "project, prompt" (or the project as first word) opens the form of the mode.
  const launch = () => {
    const t = task.trim()
    const comma = t.indexOf(',')
    const head = comma >= 0 ? t.slice(0, comma).trim() : t.split(/\s+/)[0]
    const p = projects.find((x) => x === head)
    const prompt = p ? (comma >= 0 ? t.slice(comma + 1) : t.slice(head.length)).trim() : t
    if (mode === 'now') {
      setStart((s) => ({ ...s, project: p ?? s.project, prompt: prompt || s.prompt }))
      setForm('session')
    } else if (mode === 'background') {
      setRun((r) => ({ ...r, project: p ?? r.project, prompt: prompt || r.prompt, label: r.label || itemRef(prompt) || slug(prompt) }))
      setForm('run')
    }
    setTask('')
  }

  // /dispatch and /session open their form, prefilled with the project and prompt typed after.
  const command = (t: string) => {
    const [cmd, ...rest] = t.trim().split(/\s+/)
    const words = rest.join(' ')
    const p = projects.find((x) => x === rest[0])
    if (cmd === '/dispatch') setRun((r) => ({ ...r, project: p ?? r.project, prompt: (p ? rest.slice(1).join(' ') : words) || r.prompt }))
    else setStart((s) => ({ ...s, project: p ?? s.project, prompt: (p ? rest.slice(1).join(' ') : words) || s.prompt }))
    setMode(cmd === '/dispatch' ? 'background' : 'now')
    setForm(cmd === '/dispatch' ? 'run' : 'session')
  }


  // The butler rail sends commands here as /desk?cmd=...: open the form, then drop the param.
  const cmd = useQuery().get('cmd')
  useEffect(() => {
    if (!cmd || !isCommand(cmd)) return
    command(cmd)
    const q = new URLSearchParams(location.search)
    q.delete('cmd')
    history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : ''))
    dispatchEvent(new PopStateEvent('popstate'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd])

  // A start from another screen lands here as /desk?tmux=<name>: its detail opens once it shows up.
  const started = useQuery().get('tmux')
  useEffect(() => {
    if (!started) return
    setOpening(started)
    const q = new URLSearchParams(location.search)
    q.delete('tmux')
    history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : ''))
    dispatchEvent(new PopStateEvent('popstate'))
  }, [started])

  return {
    snap, refresh, slots, agents, finished, resumable, projects, accounts,
    sheet, setSheet, log, tell, setTell, text, setText, 
    form, setForm, run, setRun, start, setStart, mode, setMode, task, setTask, launch, dispatch, open,
    send, settle, retell, answer, answerAsk, asking, said, busyOf,
    note: runsNote(snap.sections.dispatch), work, lanes, panes: shown, failedView, showAll: () => navigate(keptUrl(location.href, { failed: null })), unit, agent, focus, setFocus, paneTab: (focusSet === 'detail' ? null : focusSet) ?? 'needs' as PaneId, folded, setFolded, tab: tab ?? ((agent && agent.state !== 'setup') || unit?.kind === 'mission' ? 'transcript' : 'overview') as Tab, setTab, page, setPage,
    choose, actsOf, missionOf, paneOf, pushAll,
  }
}
type D = ReturnType<typeof useDesk>

// How old the runs on the Desk are: null when current. The raw refresh error stays in the core log.
export function runsNote(b: SectionBody | undefined): { text: string; loading: boolean } | null {
  if (!b || b.off || !b.stale) return null
  return b.updated_at ? { text: `Updating, runs as of ${clock(b.updated_at)}`, loading: false } : { text: 'Loading runs', loading: true }
}
// A count while the runs never loaded: a dash where a 0 would read as "none".
const countOf = (n: number, d: D) => (d.note?.loading && !n ? '–' : n)
const RunsNote = ({ d }: { d: D }) => (d.note ? <div className="empty dim runs-note" role="status">{d.note.text}</div> : null)

// The run the Ops page opens for a mission: its own last run, else the run of the linked work (the row itself or the
// latest run row of the mission). undefined when it has none: the button is not shown (item_452).
export function lastRunOf(m: Mission, w: WorkItem, work: WorkItem[] | null): string | undefined {
  const own = m.runs[m.runs.length - 1]?.run
  if (own) return own
  if (w.kind === 'run') return w.source.ref
  const runs = (work ?? []).filter((x) => x.kind === 'run' && x.mission === m.id)
  return runs.sort((x, y) => (y.since ?? '').localeCompare(x.since ?? ''))[0]?.source.ref
}

// Runs Push all sends (item_391): the personal needs runs with an allowed push. The pane offers it from two.
// The Push sheet text (item_391 AC3): every commit the push carries, other work's included.
export function pushText(w: WorkItem): Pick<Confirm, 'lead' | 'quote' | 'target' | 'note'> {
  const p = w.push!
  const commits = p.commits ?? []
  const other = commits.length - p.unpushed
  return {
    lead: `Push ${p.branch} of ${w.project} to ${p.remote}.`, quote: commits.length ? commits.join('\n') : undefined,
    target: [['project', w.project], ['remote', p.remote], ['branch', p.branch], ['commits', String(commits.length || p.unpushed)]],
    note: other > 0 ? `${other} of these come from other work on ${p.branch}. They go too.` : 'Only the commits listed go.',
  }
}

export function pushAllOf(items: WorkItem[]): WorkItem[] {
  return items.filter((w) => w.kind === 'run' && w.state === 'needs' && w.push?.allowed && w.push.scope === 'personal')
}

// ---- shared pieces ----
function TellBox({ d, a }: { d: D; a: Agent }) {
  return (
    <form className="in tell" onSubmit={(e) => { e.preventDefault(); if (d.text.trim()) d.send(a) }}>
      <textarea autoFocus className="f1" rows={rowsOf(d.text)} value={d.text} onKeyDown={enterSubmits} onChange={(e) => d.setText(e.target.value)}
        placeholder={`Tell ${nameOf(a)}…`} aria-label={`Text for ${nameOf(a)}`} />
      <button type="submit" className="btn p" disabled={!d.text.trim()}>Send</button>
    </form>
  )
}

// The permission prompt of a waiting session: the exact command and one button per option.
// A work push or MR asks once more on the exact text before it allows (item_175, item_462).
function Ask({ d, a }: { d: D; a: Agent }) {
  return <PromptAnswer a={a} who={nameOf(a)} busy={d.asking} onAnswer={(k) => d.answer(a, k)} onAsk={(x) => d.answerAsk(a, x)} />
}

function Timeline({ d, a, term }: { d: D; a: Agent; term?: boolean }) {
  const lines = linesOf(a, d.snap.now)
  if (term) {
    return (
      <div className="term">
        {lines.map((l, i) => (
          <div key={i}><span className={i === lines.length - 1 && a.state === 'working' ? 'c-w' : 'c-d'}>{i === lines.length - 1 && a.state === 'working' ? '›' : '✓'}</span>{' '}
            <span className={l.says ? 'c-m' : 'c-b'}>{l.tool}</span> {l.text}</div>
        ))}
      </div>
    )
  }
  return (
    <div className="tls">
      {lines.map((l, i) => (
        <div key={i} className="tl"><b>{l.t ?? ''}</b><span className={`tool ${l.says ? 'c-m' : 'c-b'}`}>{l.tool}</span><span className="f1">{l.text}</span></div>
      ))}
    </div>
  )
}

// A form submit that reads its pending label while the call it confirmed runs (item_377).
function Submit({ busy, off, children }: { busy: string; off: boolean; children: string }) {
  return <button type="submit" className="btn p" disabled={off || !!busy} aria-busy={busy ? true : undefined}>{busy || children}</button>
}

function Forms({ d }: { d: D }) {
  if (d.form === 'run') {
    const r = d.run
    return (
      <form className="form msg cr" onSubmit={(e) => { e.preventDefault(); d.dispatch() }} aria-label="New run">
        <div className="fh"><b>Background · /dispatch</b><button type="button" className="bare sm" onClick={() => d.setForm(null)}>Close</button></div>
        <label>Project<select className="field" value={r.project} onChange={(e) => d.setRun({ ...r, project: e.target.value })}>
          <option value="">Pick a project</option>{d.projects.map((p) => <option key={p}>{p}</option>)}
        </select></label>
        <label>Label<input className="field" value={r.label} onChange={(e) => d.setRun({ ...r, label: e.target.value })} placeholder="short-name" /></label>
        <label>Model<select className="field" value={r.model} onChange={(e) => d.setRun({ ...r, model: e.target.value })}>
          {MODELS.map((m) => <option key={m}>{m}</option>)}
        </select></label>
        <AccountField value={r.account} accounts={d.accounts} set={(account) => d.setRun({ ...r, account })} />
        <label>Prompt<textarea className="field" value={r.prompt} onChange={(e) => d.setRun({ ...r, prompt: e.target.value })} /></label>
        <Submit busy={d.busyOf('dispatch', 'Starting…')} off={!r.project || !r.label.trim() || !r.prompt.trim()}>Review run</Submit>
      </form>
    )
  }
  if (d.form === 'session') {
    const s = d.start
    return (
      <form className="form msg cr" onSubmit={(e) => { e.preventDefault(); d.open() }} aria-label="New session">
        <div className="fh"><b>Now · /session</b><button type="button" className="bare sm" onClick={() => d.setForm(null)}>Close</button></div>
        <label>Project<select className="field" value={s.project} onChange={(e) => d.setStart({ ...s, project: e.target.value })}>
          <option value="">Pick a project</option>{d.projects.map((p) => <option key={p}>{p}</option>)}
        </select></label>
        <AccountField value={s.account} accounts={d.accounts} set={(account) => d.setStart({ ...s, account })} />
        <label>First prompt<input className="field" value={s.prompt} onChange={(e) => d.setStart({ ...s, prompt: e.target.value })} placeholder="optional" /></label>
        <Submit busy={d.busyOf('open', 'Starting…')} off={!s.project}>Review session</Submit>
      </form>
    )
  }
  return null
}

// Reads the session transcript while a Tell it send is open, then reports delivered or
// not delivered and unmounts, which ends the reads.
function Watch({ p, onDone }: { p: Pending; onDone: (s: Delivery) => void }) {
  const conv = useConversation({ pid: p.pid }, true)
  const s = deliveryOf(p, conv.entries, useDeliveryClock([p]))
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => { if (s !== 'sending') done.current(s) }, [s])
  return null
}


// Desk actions answer in one quiet line (the butler lives in the side rail only).
function LastReply({ d }: { d: D }) {
  const last = d.log[d.log.length - 1]
  if (!last) return null
  return (
    <div className="lreply" role="status">
      <span className={`sub${last.f ? ' c-f' : ''}`}>{last.text}</span>
      {d.log.map((m, i) => m.p && m.state === 'sending' && <Watch key={i} p={m.p} onDone={(s) => d.settle(m.p!, s)} />)}
      {last.p && last.state && <DeliveryLine state={last.state} onRetry={() => d.retell(last.p!)} />}
    </div>
  )
}

// NOW opens a session, BACKGROUND a run; AFK BATCH waits on the core route.
// Which kind when (item_426, runbooks/which-kind-when.md): the three tests Butler and `crow route` follow, in order.
export const KIND_GUIDE: [string, string][] = [
  ['Session', 'talk now, owner decisions, or a push, merge, mail, Teams or int/prod action.'],
  ['Background run', 'one Ready item or runbook, no decision: read the report when it ends.'],
  ['Mission', 'otherwise: a plan, research or a report, answered from the Inbox over time.'],
]
function KindGuide({ open }: { open?: boolean }) {
  return (
    <details className="kguide" open={open}>
      <summary>Which kind when</summary>
      <ol>{KIND_GUIDE.map(([k, t]) => <li key={k}><b>{k}</b>: {t}</li>)}</ol>
    </details>
  )
}

function Launcher({ d }: { d: D }) {
  return (
    <div className="launch">
      <form className="lrow" onSubmit={(e) => { e.preventDefault(); d.launch() }} aria-label="Launch">
        <input id="dk-new" className="field f1" value={d.task} onChange={(e) => d.setTask(e.target.value)} placeholder="new task… project, prompt" aria-label="New task" />
        <div className="segs" role="group" aria-label="Launch mode">
          {MODES.map(([m, label]) => (
            <button type="button" key={m} className={`seg${d.mode === m ? ' on' : ''}`} aria-pressed={d.mode === m} disabled={m === 'afk'}
              title={m === 'afk' ? `Arrives with the core AFK batch route (${CORE})` : undefined} onClick={() => d.setMode(m)}>{label}</button>
          ))}
        </div>
        <button type="submit" className="btn p sm">Launch</button>
      </form>
      <Forms d={d} />
      <KindGuide />
    </div>
  )
}

function Summary({ d }: { d: D }) {
  const s = summaryOf(d.panes)
  const num = (n: number) => <span className="n">{countOf(n, d)}</span>
  return <span className="sum"><span className={s.needs ? 'c-n' : undefined}>{num(s.needs)} need you</span><Sep />{num(s.blocked)} blocked<Sep />{num(s.moving)} moving<Sep />{num(s.idle)} idle<Sep />{num(s.queued)} queued</span>
}

// ---- panes ----
const EMPTY: Record<PaneId, string> = {
  needs: 'Nothing waits on you.', blocked: 'Nothing blocked.', moving: 'Nothing runs.', idle: 'No session at its prompt.', queued: 'Nothing queued.', done: 'Nothing finished yet.',
}

// B1 pulse (item_405): a working session's pace from its last tool call. Fast within 30 s, slow up
// to five minutes, flat past that.
const paceOf = (a: Agent): Pace => {
  const s = a.last_activity_s ?? 0
  return s <= 30 ? 'active' : s <= 300 ? 'quiet' : 'stalled'
}

// Kind icon of a unit; data-tag carries its text tag for themes that show tags (gundam).
function Ki({ w, size, need }: { w: WorkItem; size?: number; need?: string }) {
  const t = deskTag(w)
  const ki = <span className={`ki ${t.tone === 'f' ? stateClass('failed') : stateClass(w.state)}`} data-tag={t.tag} data-tone={t.tone}><KindIcon kind={w.kind} size={size} /></span>
  if (!need) return ki
  // The beacon sits beside the badge, not in it: a theme's clipped badge would cut it.
  return (
    <span key={need} className="mx-need">
      {ki}
      <span className="mx-dkb" aria-hidden><i className="mx-b-ring" /><i className="mx-b-ring mx-b-r2" /><i className="mx-b-br mx-tl" /><i className="mx-b-br mx-tr" /><i className="mx-b-br mx-bl" /><i className="mx-b-br mx-br" /></span>
    </span>
  )
}

// A main-branch pipeline row (item_456) opens the pipeline page; an MR row opens the MR.
export const openLabel = (w: WorkItem) => (w.source.section === 'pipelines' ? 'Open pipeline' : 'Open MR')

// Kind column (item_446): one outlined icon per kind. A parked session is a session; an MR row
// (review or pipeline) is a pipeline.
type UnitKind = 'session' | 'run' | 'mission' | 'pipeline'
const KINDS: UnitKind[] = ['session', 'run', 'mission', 'pipeline']
const unitKind = (k: WorkItem['kind']): UnitKind => (k === 'parked' ? 'session' : k === 'mr' ? 'pipeline' : k)
function Kc({ kind }: { kind: WorkItem['kind'] | UnitKind }) {
  const k = kind === 'pipeline' ? kind : unitKind(kind)
  return <span className={`kc k-${k}`} aria-hidden><KindIcon kind={k} size={12} /></span>
}
// The kind word that opens the sub line, in the colour of its kind.
function Kw({ kind }: { kind: WorkItem['kind'] }) {
  const k = unitKind(kind)
  return <span className={`kw k-${k}`}>{TAG_LABEL[k]}</span>
}
function KindLegend() {
  return <div className="klegend" aria-label="Kinds">{KINDS.map((k) => <span key={k}><Kc kind={k} />{TAG_LABEL[k]}</span>)}</div>
}

// C1 beacon (item_405): a row that needs you rings once, then holds a glow. The key is the open prompt,
// so a new ask rings again.
const needKey = (a?: Agent) => (a && agentNeeds(a) && motionOn() ? `n:${a.prompt?.id ?? a.state ?? ''}` : undefined)

// G1/G2 outcome (item_405): a row whose state turns done or failed flashes once green or red. The last
// state per row lives outside the row, so a row that moves to the Done pane still sees the change.
const lastState = new Map<string, string>()
function useOutcome(w: WorkItem, row: RefObject<HTMLElement | null>): string {
  const [flash, setFlash] = useState('')
  useEffect(() => {
    const prev = lastState.get(w.id)
    lastState.set(w.id, w.state)
    if (prev && prev !== w.state && (w.state === 'done' || w.state === 'failed') && motionOn()) {
      setFlash(w.state === 'done' ? ' mx-flash-ok' : ' mx-flash-fail')
      if (w.state === 'failed') cue('fail', row.current)
      else react('nod', row.current)
    }
  }, [w.id, w.state])
  return flash
}

// Roaming head (item_405 step 8): a row that starts needing you calls the head over.
const lastNeed = new Map<string, string | undefined>()
function useNeedCue(id: string, need: string | undefined, row: RefObject<HTMLElement | null>) {
  useEffect(() => { if (changed(lastNeed, id, need) && need) cue('ask', row.current) }, [id, need])
}

// The row of a unit that ended over budget leaves out a bare "report v<N>": both do not fit on a laptop.
const rowWhy = (w: WorkItem) => (w.over_budget && /^report v\d+$/.test(w.why ?? '') ? undefined : w.why)

// A running landing shows its step and a clock (item_543). It ticks between two snapshots.
function LandClock({ land, now }: { land: WorkLand; now: Date }) {
  const [gone, setGone] = useState(0)
  useEffect(() => {
    const from = Date.now()
    setGone(0)
    const t = setInterval(() => setGone(Date.now() - from), 1000)
    return () => clearInterval(t)
  }, [now.getTime()])
  return <>{landWhen(land, now.getTime() + gone)}</>
}

function Unit({ d, w, child, phone }: { d: D; w: WorkItem; child?: boolean; phone?: boolean }) {
  const landing = landingOf(w)
  const on = d.unit?.id === w.id
  const a = agentOf(w, d.agents)
  const row = useRef<HTMLButtonElement>(null)
  const flash = useOutcome(w, row)
  const need = needKey(a)
  useNeedCue(w.id, need, row)
  // A waiting prompt names its command on the row (item_462), not only the tool.
  const ap = w.state === 'needs' && a ? promptOf(a) : undefined
  const why = ap ? promptLine(ap) : rowWhy(w)
  // A session at its prompt shows how long its cache stays hot and what a late resume costs (item_470).
  const cache = a && (a.state === 'waiting' || a.state === 'idle') ? cacheLine(a.cache) : null
  // The phone row is too narrow for "over budget $X of $Y"; a long line wraps before the amount.
  const over = phone ? w.over_budget?.replace(/^over budget /, 'over ') : w.over_budget
  return (
    <button ref={row} type="button" className={`mrow unit ${w.state}${child ? ' child' : ''}${on ? ' on' : ''}${flash}`} aria-current={on || undefined} onClick={() => d.choose(w)}
      data-sess={a?.session_id ?? undefined} data-run={w.kind === 'run' ? w.source.ref : undefined}>
      <Kc kind={w.kind} />
      <Ki w={w} need={need} />
      <span className="ti"><b>{w.title}</b><span className={`sub${w.over_budget ? ' over' : ''}`}><Kw kind={w.kind} />{w.project}{w.sub && <><Sep />{w.sub}</>}{why && <><Sep />{why}</>}{w.over_budget && <><Sep /><span className="c-n">{over}</span></>}{cache && <><Sep />{cache}</>}</span></span>
      <span className="st">{a?.state === 'working' && motionOn() && <Pulse pace={paceOf(a)} still={false} />}{landing ? <LandClock land={landing} now={d.snap.now} /> : workWhen(w, d.snap.now)}</span>
    </button>
  )
}

// Needs you lists its MRs as one line (item_312): each ref opens the MR on the tab that acts on it.
const seenMrs = new Set<string>()
let mrsSeen = false
function MrLine({ items }: { items: WorkItem[] }) {
  const s = mrSummaryOf(items)
  const line = useRef<HTMLDivElement>(null)
  const hrefs = s ? s.groups.flatMap((g) => g.links.map((l) => l.href)) : []
  useEffect(() => {
    const fresh = hrefs.filter((h) => !seenMrs.has(h))
    fresh.forEach((h) => seenMrs.add(h))
    if (mrsSeen && fresh.length && motionOn()) cue('ask', line.current?.querySelector(`a[href="${CSS.escape(fresh[0])}"]`) ?? line.current)
    mrsSeen = true
  }, [hrefs.join(' ')])
  if (!s) return null
  return (
    <div ref={line} className="mrow mrsum">
      <Kc kind="mr" />
      <span className={`ki ${stateClass('needs')}`} data-tag="REVW" data-tone="t"><KindIcon kind="mr" /></span>
      <span className="ti"><b>{s.n} MR{s.n > 1 ? 's' : ''} need you</b>
        <span className="mrrefs">
          {s.groups.map((g) => (
            <span key={g.say} className="grp">
              <span className="say">{g.say}</span>
              {g.links.map((l) => <Link key={l.href} className="ref" href={l.href}>{l.ref}</Link>)}
            </span>
          ))}
        </span>
      </span>
    </div>
  )
}

function Pane({ d, id, phone }: { d: D; id: PaneId; phone?: boolean }) {
  const items = d.panes[id]
  const n = PANE_IDS.indexOf(id) + 1
  const on = d.focus === id
  const empty = d.note?.loading ? 'Not loaded yet.' : EMPTY[id]
  const pushable = id === 'needs' ? pushAllOf(items) : []
  if (id === 'queued' && d.folded && !phone) {
    return (
      <Deck n={n} title={PANE_TITLE[id]} cls={`p-${id} folded`} on={on} aside={<span className="num">{countOf(items.length, d)} · folded ▸</span>}>
        <button type="button" className="mrow qline" aria-expanded={false} onClick={() => { d.setFolded(false); d.setFocus('queued') }}>
          <span className="ti sub">{items.length ? items.map((w) => w.title).join(' · ') : empty}</span>
        </button>
      </Deck>
    )
  }
  return (
    <Deck n={n} title={PANE_TITLE[id]} cls={`p-${id}`} on={on} count={countOf(items.length, d)}
      aside={id === 'needs' && d.failedView ? <span className="num">{countOf(items.length, d)} failed · <button type="button" className="lnk" onClick={d.showAll}>Show all</button></span>
        : id === 'needs' && pushable.length > 1 ? <span className="num">{items.length} · <button type="button" className="lnk" onClick={() => d.pushAll(pushable)}>Push all {pushable.length}</button></span> : undefined}>
      {(phone || id === PANE_IDS[0]) && <KindLegend />}
      <div className="mlist">
        {items.length === 0 && <div className="empty dim">{empty}</div>}
        {id === 'needs' && <MrLine items={items} />}
        {paneGroups(paneUnits(id, items)).map((g) => (
          <Fragment key={g.item.id}>
            <Unit d={d} w={g.item} phone={phone} />
            {g.children.map((c) => <Unit key={c.id} d={d} w={c} child phone={phone} />)}
          </Fragment>
        ))}
      </div>
    </Deck>
  )
}

// ---- detail ----
function Facts({ d, w, a }: { d: D; w: WorkItem; a?: Agent }) {
  const f = d.finished.find((x) => x.run_id === w.source.ref)
  const landing = landingOf(w)
  const m = d.missionOf(w)
  const rep = useRunReport(w)
  const items = itemRefs(rep?.prompt)
  const item = itemRef(w.title) ?? itemRef(a?.label) ?? itemRef(a?.last_prompt) ?? itemRef(m?.goal) ?? items[0]
  const end = rep?.end_state || m?.end_state
  return (
    <>
      <dl className="facts">
        <div><dt>State</dt><dd className={stateClass(w.state)}>{a?.state === 'setup' ? said(a) : LABEL[w.state]}</dd></div>
        <div><dt>When</dt><dd>{landing ? <LandClock land={landing} now={d.snap.now} /> : workWhen(w, d.snap.now) || '—'}</dd></div>
        {w.ask && <div><dt>{w.ask.state === 'open' ? 'Question' : 'Answer not started'}</dt><dd><Link href={`/inbox?item=${encodeURIComponent(`q:${w.ask.id}`)}`}>{w.ask.title}</Link></dd></div>}
        <div><dt>Account</dt><dd>{a?.account ?? f?.account ?? rep?.account ?? '—'}</dd></div>
        {rep?.model && <div><dt>Model</dt><dd>{rep.model}</dd></div>}
        <div><dt>Last action</dt><dd>{a?.last_action ?? '—'}</dd></div>
        {cacheLine(a?.cache) && <div><dt>Cache</dt><dd>{cacheLine(a?.cache)?.replace(/^cache /, '')}</dd></div>}
        <div><dt>Item</dt><dd>{items.length > 1 ? items.join(', ') : (item ?? '—')}</dd></div>
        {end && <div><dt>End state</dt><dd>{end}</dd></div>}
      </dl>
      {w.kind === 'run' && <RunSignals signals={rep?.signals} label={rep?.label || w.title} report={`/ops?run=${encodeURIComponent(w.source.ref)}`} />}
      {w.kind === 'run' && rep?.report && <div><div className="lbl"><span>Report</span></div><div className="quote md"><Reply text={rep.report} /></div>{rep.spend && <div className="sm num">{spendText(rep)}</div>}</div>}
    </>
  )
}

// The run report of a run row (ledger record, prompt copy, final message), undefined while loading or when none.
function useRunReport(w: WorkItem): RunReport | undefined {
  const src = useSource()
  const id = w.kind === 'run' ? w.source.ref : ''
  const [rep, setRep] = useState<RunReport | undefined>()
  useEffect(() => {
    setRep(undefined)
    if (!id) return
    let on = true
    src.run(id).then((r) => { if (on) setRep(r) }, () => {})
    return () => { on = false }
  }, [src, id, w.state])
  return rep
}

const MISSION_VERB: Partial<Record<InboxVerb, string>> = { go: 'Approve', dig: 'Send note', no: 'Reject', ok: 'OK', msg: 'Send note' }

// What a waiting mission asks (a question, or a plan or report to approve) and its answer buttons.
function MissionAsk({ d, m }: { d: D; m: Mission }) {
  const open = d.snap.inbox.filter((r) => r.mission === m.id && r.state === 'open' && r.type !== 'fyi')
  const a = useAnswer(open[0], d.snap.inbox, d.snap.missions, d.refresh)
  const item = a.item
  if (!item) return null
  const what = item.source === 'questions' ? 'asks' : `wants your OK on ${item.source} v${item.version}`
  return (
    <div className="pq" role="group" aria-label={`${title(m)} waits on you`}>
      <div className="pqh"><span className="tool c-n">◆ Mission {what}</span>{open.length > 1 && <span className="sm f1">{open.length - 1} more in Inbox</span>}</div>
      <div className="quote">{item.ask}</div>
      <div className="sm">{item.file}</div>
      <input className="inote" placeholder="Change or note (optional)" aria-label="Change or note"
        value={a.text} onChange={(e) => a.setText(e.target.value)} disabled={a.busy} />
      {a.error && <div className="err" role="alert">{a.error}</div>}
      <div className="btnrow">
        {item.verbs.map((v, n) => (
          <button key={v} type="button" className={`btn${n === 0 ? ' p' : REJECT.includes(v) ? ' x' : ''}`}
            onClick={() => void a.send(v)} disabled={a.busy} aria-busy={a.busy}>{MISSION_VERB[v] ?? verbLabel(v)}</button>
        ))}
      </div>
    </div>
  )
}

// A reply to a mission with no row to answer (item_461): failed, parked on a report that
// did not parse, or done after asking. Lists what the last version asked; the reply
// queues the mission, which resumes with it.
function MissionReply({ d, m }: { d: D; m: Mission }) {
  const src = useSource()
  const n = replyVersion(m)
  const [qs, setQs] = useState<GateQuestion[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    setQs([])
    if (!src.questions || n < 1) return
    let on = true
    src.questions(m.id, n).then((q) => { if (on) setQs(q) }, () => {})
    return () => { on = false }
  }, [src, m.id, n])
  if (!replyable(m, d.snap.inbox, qs.length)) return null
  const send = async () => {
    setBusy(true)
    setError('')
    try {
      await src.actions.missionReply(m.id, text, n)
      setText('')
      await d.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="pq" role="group" aria-label={`Reply to ${title(m)}`} onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) void send() }}>
      <div className="pqh"><span className="tool c-n">◆ {qs.length ? 'Mission asked' : 'Reply to the mission'}</span><span className="sm f1">v{n}</span></div>
      {m.incident && <div className="sm">{m.incident}</div>}
      {qs.map((q) => (
        <div key={q.id} className="quote">{q.text}{q.choices?.length ? ` (${q.choices.map((c) => c.label).join(' · ')})` : ''}</div>
      ))}
      <textarea className="inote" rows={rowsOf(text)} value={text} onKeyDown={enterSubmits} onChange={(e) => setText(e.target.value)} disabled={busy}
        placeholder="Your answer. The mission resumes with it." aria-label={`Reply to ${title(m)}`} />
      {error && <div className="err" role="alert">{error}</div>}
      <div className="btnrow">
        <button type="submit" className="btn p" disabled={busy || !text.trim()} aria-busy={busy}>Send answer</button>
      </div>
    </form>
  )
}

// What the session or run left running in the background (item_475): kind, label, running time.
export function BackgroundTasks({ a, now }: { a: Agent; now: Date }) {
  const tasks = a.background_tasks ?? []
  if (!tasks.length) return null
  return (
    <div className="bgt" role="group" aria-label="Background tasks">
      <div className="lbl"><span>Background tasks</span><span className="num">{tasks.length}</span></div>
      {tasks.map((t, i) => (
        <div key={i} className="tl"><span className="tool c-b">{t.kind}</span><span className="f1">{t.label || 'No description'}</span>
          <span className="num">{t.started_at ? duration(t.started_at, now) : '—'}</span></div>
      ))}
    </div>
  )
}

function Overview({ d, w, a }: { d: D; w: WorkItem; a?: Agent }) {
  return (
    <>
      <Facts d={d} w={w} a={a} />
      {w.state === 'failed' && <div className="why c-f">{w.why ? `Failed: ${w.why}.` : 'Failed. The cause is not recorded.'}</div>}
      {w.state !== 'failed' && w.why && <div className="why">{w.why}</div>}
      {w.over_budget && <div className="why c-n">{w.over_budget}</div>}
      {a && <BackgroundTasks a={a} now={d.snap.now} />}
      {a?.prompt && <Ask d={d} a={a} />}
      {w.kind === 'mission' && d.missionOf(w) && <MissionAsk d={d} m={d.missionOf(w)!} />}
      {w.kind === 'mission' && d.missionOf(w) && <MissionReply d={d} m={d.missionOf(w)!} />}
      {d.tell && a?.kind === 'session' && <TellBox d={d} a={a} />}
      {a?.last_prompt && <div><div className="lbl"><span>Last prompt</span></div><div className="quote">{a.last_prompt}</div></div>}
      <div className="note dim">Context, commits and files arrive with the core fields ({CORE}).</div>
    </>
  )
}

const NO_TRANSCRIPT: Record<WorkItem['kind'], string> = {
  session: 'This session is gone. Its conversation can be resumed from Parked.',
  run: 'This run has ended. Its transcript is read only; its commits stay on the run branch.',
  parked: 'Parked on a usage limit. Resume it to read the transcript.',
  mission: 'A mission has no transcript of its own. Open one of its runs.',
  mr: 'An MR has no transcript. Open it on the forge.',
}

function MissionRuns({ m }: { m: Mission }) {
  if (!m.runs.length) return <div className="empty dim">No run yet.</div>
  return (
    <div className="tls">
      {m.runs.map((r) => (
        <div key={r.run} className="tl"><b>{time(new Date(r.started))}</b><span className="tool c-b">{r.run.slice(0, 8)}</span>
          <span className="f1">{r.account}{r.ended ? ` · ended ${time(new Date(r.ended))}` : ' · running'}{r.cause ? ` · ${r.cause}` : ''}</span></div>
      ))}
    </div>
  )
}

function Body({ d, w, a }: { d: D; w: WorkItem; a?: Agent }) {
  if (d.tab === 'transcript') {
    return a
      ? <AgentChat key={a.pid} snap={d.snap} refresh={d.refresh} target={{ pid: a.pid }} log={<Timeline d={d} a={a} term />} />
      : w.kind === 'mission'
        ? <AgentChat key={w.source.ref} snap={d.snap} refresh={d.refresh} target={{ mission: w.source.ref }} log={d.missionOf(w) ? <MissionRuns m={d.missionOf(w)!} /> : <div className="empty dim">No run yet.</div>} />
        : w.kind === 'run' && (w.state !== 'queued' || w.land)
          // An ended run keeps its transcript, read once (item_318); the live one above polls.
          ? <AgentChat key={w.source.ref} snap={d.snap} refresh={d.refresh} target={{ run: w.source.ref }} log={<div className="empty dim">{NO_TRANSCRIPT.run}</div>} />
          : <div className="empty dim">{NO_TRANSCRIPT[w.kind]}</div>
  }
  if (d.tab === 'timeline') {
    const m = d.missionOf(w)
    if (a) return <Timeline d={d} a={a} />
    if (m) return <MissionRuns m={m} />
    return <div className="empty dim">{w.since ? `${LABEL[w.state]} since ${time(new Date(w.since))}.` : 'No timeline for this unit.'}</div>
  }
  if (d.tab === 'files') return <div className="empty dim">Files arrive with the core fields ({CORE}).</div>
  return <Overview d={d} w={w} a={a} />
}

// A mission with an open Inbox ask is answered in its own conversation, not its session chat (owner pick, item_472).
const asksOwner = (d: D, w: WorkItem) => w.kind === 'mission' && d.snap.inbox.some((r) => r.mission === w.source.ref && r.state === 'open' && r.type !== 'fyi')

// The MRs a mission works on, each opening the MRs screen on the tab that acts on it (item_472 AC6).
function MissionMrs({ d, w }: { d: D; w: WorkItem }) {
  const links = missionMrLinks(w.source.ref, d.work)
  if (!links.length) return null
  return (
    <div className="mrrefs mmrs">
      {links.map((l) => <Link key={l.href} className="ref" href={l.href}>{l.ref} {l.tab}</Link>)}
    </div>
  )
}

function Detail({ d, w, phone }: { d: D; w: WorkItem; phone?: boolean }) {
  const a = d.agent
  // The session chat carries its own reply box, Pause, Wrap, Clear and Stop; the footer keeps the rest.
  const inChat = d.tab === 'transcript' && (a?.kind === 'session' || w.kind === 'mission')
  const acts = d.actsOf(w).filter((x) => !inChat || !CHAT_ACTS.includes(x.label))
  const pane = d.paneOf(w)
  const inner = (
    <div className={`mdet${phone ? ' ph' : ''}`}>
      {phone && pane && <button type="button" className="mback" onClick={() => d.setPage(false)}><span className="bk">◀ [{PANE_IDS.indexOf(pane) + 1}] {PANE_TITLE[pane]}</span></button>}
      <DeskHead w={w} a={a} snap={d.snap} agents={d.agents} lanes={d.lanes} phone={phone} />
      <div className="mtabs" role="tablist" aria-label="Detail">
        {TABS.map(([t, label]) => (
          <button type="button" role="tab" key={t} className={`mtab${d.tab === t ? ' on' : ''}`} aria-selected={d.tab === t} onClick={() => d.setTab(t)}>{label}</button>
        ))}
      </div>
      {w.kind === 'mission' && <MissionMrs d={d} w={w} />}
      <div className={`mbody tab-${d.tab}`}><Body d={d} w={w} a={asksOwner(d, w) ? undefined : a} /></div>
      {acts.length > 0 && (
        <div className="macts">
          <div className="btnrow">
            {acts.map((x) => (
              <button type="button" key={x.label} className={`btn sm${x.p ? ' p' : ''}${x.x ? ' x' : ''}`} onClick={x.run}
                disabled={!!x.busy} aria-busy={x.busy ? true : undefined}>
                {x.busy || x.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {d.said?.at === w.id && <div className="dsaid c-f" role="status">{d.said.text}</div>}
    </div>
  )
  if (phone) return inner
  return <Deck n={PANE_IDS.length + 1} title={w.title} cls="p-detail" on={d.focus === 'detail'} aside={<span>{w.project} · {KIND_LABEL[w.kind].toLowerCase()}</span>}>{inner}</Deck>
}


// The supervisor strip under the launcher (item_416, owner pick A); a child opens its unit.
function SupStrip({ d }: { d: D }) {
  const v = useSupervisorView(d.snap)
  const pick = useRef((id: string) => { const w = d.work?.find((x) => x.id === id); if (w) d.choose(w) })
  pick.current = (id: string) => { const w = d.work?.find((x) => x.id === id); if (w) d.choose(w) }
  useEffect(() => {
    const on = (e: Event) => pick.current((e as CustomEvent<string>).detail)
    addEventListener(PICK_UNIT, on)
    return () => removeEventListener(PICK_UNIT, on)
  }, [])
  if (!v) return null
  return <SupervisorStrip v={v} pick={(id) => pick.current(id)} />
}

// ---- laptop ----
function DeskLaptop({ d }: { d: D }) {
  const panes = useRef<HTMLDivElement>(null)
  return (
    <div className="desk dk m-lp">
      {/* No title bar: the nav pill names the page and each pane carries its count. */}
      <h1 className="sr-only">Desk</h1>
      <Launcher d={d} />
      <RunsNote d={d} />
      <SupStrip d={d} />
      <LastReply d={d} />
      <div className="mgrid">
        <div className="mpanes" ref={panes}>
          {PANE_IDS.map((id) => <Pane key={id} d={d} id={id} />)}
          {motionOn() && <Wires box={panes} children={childrenOf(d.snap.sections.children?.data)} />}
        </div>
        {d.unit
          ? <Detail d={d} w={d.unit} />
          : <Deck n={PANE_IDS.length + 1} title="Detail" cls="p-detail"><div className="empty dim">{d.note?.loading ? 'Not loaded yet.' : 'Nothing on the desk. Launch a task above.'}</div><KindGuide open /></Deck>}
      </div>
    </div>
  )
}

const CHAT_ACTS = ['Answer', 'Allow', 'Message', 'Pause', 'Wrap', 'Clear', 'Stop']

// ---- phone: pane tabs, one pane, the detail as its own page ----
const SHORT: Record<PaneId, string> = { needs: 'Needs', blocked: 'Blocked', moving: 'Moving', idle: 'Idle', queued: 'Queued', done: 'Done' }
function DeskPhone({ d }: { d: D }) {
  if (d.page && d.unit) return <div className="desk dk m-ph"><Detail d={d} w={d.unit} phone /></div>
  // The phone opens on Needs you, or the pane picked by hand; never the pane of the remembered pick.
  const tab = d.paneTab
  return (
    <div className="desk dk m-ph">
      <div className="mhead"><h1>Desk</h1><Summary d={d} /></div>
      <RunsNote d={d} />
      <SupStrip d={d} />
      <div className="segs ptabs" role="tablist" aria-label="Panes">
        {PANE_IDS.map((id) => (
          <button type="button" role="tab" key={id} className={`seg${tab === id ? ' on' : ''}`} aria-selected={tab === id} onClick={() => d.setFocus(id)}>
            {SHORT[id]} <span className="num">{countOf(d.panes[id].length, d)}</span>
          </button>
        ))}
      </div>
      <Pane d={d} id={tab} phone />
      <Launcher d={d} />
      <LastReply d={d} />
    </div>
  )
}

export function Desk({ snap, refresh }: { snap: Snapshot; refresh: () => Promise<void> }) {
  const d = useDesk(snap, refresh)
  const lp = useMedia(LAPTOP)
  return (
    <>
      {lp ? <DeskLaptop d={d} /> : <DeskPhone d={d} />}
      {d.sheet && <Sheet c={d.sheet} onClose={() => d.setSheet(null)} />}
    </>
  )
}
