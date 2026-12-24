import { missions as coreMissions, inbox as coreInbox } from 'virtual:core-records'
import { heroes as brickHeroes, pages as brickPages, themes as nestThemes } from 'virtual:nest-modules'
import stateMissions from '../../fixtures/states/missions.json'
import stateInbox from '../../fixtures/states/inbox.json'
import stateAgenda from '../../fixtures/states/agenda.json'
import stateLive from '../../fixtures/states/live.json'
import stateWork from '../../fixtures/states/work.json'
import stateOps from '../../fixtures/states/ops.json'
import stateMrs from '../../fixtures/states/mrs.json'
import stateWeek from '../../fixtures/states/agenda-week.json'
import stateReports from '../../fixtures/states/reports.json'
import stateJobs from '../../fixtures/states/jobs.json'
import stateReviews from '../../fixtures/states/reviews.json'
import statePortfolio from '../../fixtures/states/portfolio.json'
import { ApiError } from './api'
import { fixtureBrief } from './brief'
import { fixtureButler, type ButlerMsg } from './butler'
import { chatKey, type ChatTarget, type ConversationPage, type Entry, type PageAsk } from './conversation'
import { cutsOf, type Actions, type Dispatch, type LiveReply, type RescuePreview, type Resumable } from './live'
import type { Modules } from './modules'
import { isLive, shortPath, type Changes, type Ops, type OpsQueued } from './ops'
import type { NestBuild, NestKnown, NestSave, NestSaved, NestSettings, SettingsApi } from './settings'
import { EMPTY_REVIEW, postText, verdictOf, type Decision, type FindingState, type Review, type ReviewAction, type ReviewCommit, type ReviewRef, type ReviewStart } from './review'
import type { DataSource } from './source'
import type { WorkItem } from './work'
import { budgetPaused, CANCELLABLE, replyVersion } from './state'
import type { AgendaEvent, AskCards, GateAnswer, GateQuestion, InboxItem, InboxVerb, Mission, SectionBody, SectionName } from './types'
import type { UsageData } from './usage'
import type { SupervisorFeed } from './supervisorCard'
import { usageFixture } from './usageFixture'

// Shared core-contract records plus Nest-local records that cover every UI state.
const MISSIONS = [...coreMissions, ...stateMissions] as Mission[]
const INBOX = [...coreInbox, ...stateInbox] as InboxItem[]
const AGENDA = stateAgenda as AgendaEvent[]
const NOW = new Date('2026-11-09T16:10:00+01:00')
// Sections without a state fixture stay empty until their screens bring one (item_171/172).
const NO_SECTION: SectionBody = { data: null, stale: false, updated_at: null }
type LiveData = Partial<Record<SectionName, unknown>>
// The work feed (item_204) over the live fixture: one row per kind and state, a mission rollup.
// The MRs board (item_225) also carries the fields crow-mrs does not serve yet (src/data/mrs.ts).
// The Agenda (item_226) adds crow-today `week` and dated crow-checks rows.
// Reports (item_258): settled AFK reports, rollups and retros; jobs carries the retro routine.
// Projects (item_329): one card per health, generic names.
const LIVE: LiveData = {
  ...stateLive, work: stateWork, mrs: stateMrs, reports: stateReports, jobs: stateJobs, portfolio: statePortfolio,
  today: { ...stateLive.today, week: stateWeek.week },
  checks: { ...stateLive.checks, rows: [...stateLive.checks.rows, ...stateWeek.checks] },
  // item_415: two live children of the shared registry, each a thread in the Butler chat.
  children: {
    schema: 1, live: 2, children: [
      { id: 'k-nest', kind: 'session', project: 'nest', task: 'build the home screen', state: 'waiting', live: true, launch_pid: 5151, account: 'work' },
      { id: 'k-lambda', kind: 'session', project: 'lambda', task: 'fix timeout', state: 'working', live: true, launch_pid: 5252, account: 'work' },
    ],
  },
}

// In-memory live actions over the fixture sections: they check targets like core
// (404 unknown, 409 full slots) and change the section so a refetch shows the result.
// The last answer sent, for headless checks (doc comments, item_351): fixtures only.
const last = (a: { item: string; verb: string; text: string; words?: string[] }) => { (globalThis as { nestLastAnswer?: unknown }).nestLastAnswer = a }
type MissionActions = 'missionAnswer' | 'missionNote' | 'missionReply' | 'missionStop' | 'missionContinue' | 'missionCancel' | 'inboxHide' | 'askAnswer' | 'approvalAnswer' | 'decisionAnswer'
type QueueActions = 'missionMove' | 'missionNext' | 'missionStart' | 'queueRetry' | 'queueDismiss' | 'queuePreview' | 'queueAdd' | 'queueCancel'

function fixtureActions(data: LiveData, bodies: Map<SectionName, SectionBody>, now: Date): Omit<Actions, MissionActions | QueueActions> {
  const set = (name: SectionName, v: unknown) => {
    data[name] = v
    bodies.delete(name)
  }
  const dispatch = () => data.dispatch as Dispatch
  const reply = (action: string, target: string, extra: Partial<LiveReply> = {}): LiveReply =>
    ({ ts: now.toISOString(), actor: 'owner', surface: 'nest', action, target, ok: true, code: 0, message: 'done', ...extra })
  const agent = (pid: number) => {
    const a = dispatch().agents.find((x) => x.pid === pid)
    if (!a) throw new ApiError(404, `no live session with pid ${pid}`)
    return a
  }
  const drop = (pid: number) => {
    const d = dispatch()
    const a = agent(pid)
    set('dispatch', { ...d, slots: { ...d.slots, busy: d.slots.busy - (a.kind === 'run' ? 1 : 0) }, agents: d.agents.filter((x) => x !== a) })
    return a
  }
  // What `crow-relaunch rescue <account> --dry-run --json` answers for the fixture sessions.
  const rescueOf = (account: string): RescuePreview => {
    const rows = (data.sessions as { sessions: Resumable[] }).sessions.filter((r) => r.account === account && cutsOf({ data: { sessions: [r] } } as unknown as SectionBody, undefined, now).length)
    const held = dispatch().agents.filter((x) => x.kind === 'session' && x.state === 'limit' && x.account === account && x.session_id)
    return {
      source: account, target: account === 'main' ? 'spare' : 'main', left: [],
      sessions: [
        ...held.map((x) => ({ id: x.session_id!, cwd: x.cwd, why: 'open (limit)', prompt: x.last_prompt ?? '', open: true })),
        ...rows.filter((r) => !held.some((x) => x.session_id === r.conversation_id)).map((r) => ({ id: r.conversation_id, cwd: r.cwd, why: 'cut off', prompt: r.last_prompt ?? '', open: false })),
      ],
    }
  }
  return {
    async send(pid, text) {
      const a = agent(pid)
      if (!text.trim()) throw new ApiError(400, 'text is empty')
      return reply('send', String(pid), { text, account: a.account, project: a.project })
    },
    async interrupt(pid) {
      const a = agent(pid)
      return reply('interrupt', String(pid), { account: a.account, project: a.project })
    },
    async answer(pid, prompt, option, confirm) {
      const a = agent(pid)
      const p = a.prompt
      if (!p || p.id !== prompt) throw new ApiError(409, `pid ${pid} no longer waits on prompt ${prompt}`)
      if (option === 'allow' && p.work_approval && (confirm !== p.detail || p.truncated)) throw new ApiError(409, `work approval on ${p.work_approval}: allow it on the exact text it shows`)
      const d = dispatch()
      set('dispatch', { ...d, agents: d.agents.map((x) => (x === a ? { ...x, prompt: null, state: option === 'allow' ? 'working' : 'idle' } : x)) })
      return reply('answer', String(pid), { text: `${option}: ${p.tool} ${p.detail}`, account: a.account, project: a.project })
    },
    async ask(pid, prompt, answers) {
      const a = agent(pid)
      const p = a.prompt
      if (!p || p.id !== prompt) throw new ApiError(409, `pid ${pid} no longer waits on prompt ${prompt}`)
      if (!p.questions || answers.length !== p.questions.length) throw new ApiError(400, 'answers: one entry per question')
      const d = dispatch()
      set('dispatch', { ...d, agents: d.agents.map((x) => (x === a ? { ...x, prompt: null, state: 'working' } : x)) })
      return reply('answer', String(pid), { text: `answers: ${p.tool} ${p.detail}`, account: a.account, project: a.project })
    },
    async stop(pid) {
      const a = drop(pid)
      return reply('stop', String(pid), { account: a.account, project: a.project })
    },
    async attach(pid) {
      const a = dispatch().agents.find((x) => x.pid === pid)
      if (!a) throw new ApiError(404, `no agent with pid ${pid}`)
      return reply('attach', String(pid), { account: a.account, project: a.project, message: a.tmux ? `opened a terminal on tmux session ${a.tmux}` : 'focused its window' })
    },
    // A fixed claude screen with colors; keys and resize only check the target (sessions, not runs).
    async screen(pid) {
      const a = agent(pid)
      if (a.kind === 'run') throw new ApiError(409, `${pid} is a background run, it has no screen`)
      const lines = ['\x1b[38;5;174m╭───────────────────────────────╮\x1b[39m', `\x1b[38;5;174m│\x1b[39m \x1b[1m${a.project}\x1b[22m on ${a.account}`, '\x1b[38;5;174m╰───────────────────────────────╯\x1b[39m', '', '\x1b[2m> \x1b[22m']
      return { lines, cols: 80, rows: 24, cursor: { x: 2, y: 4, shown: true } }
    },
    async keys(pid) {
      if (agent(pid).kind === 'run') throw new ApiError(409, `${pid} is a background run, it has no screen`)
      return { ok: true }
    },
    async resize(pid) {
      if (agent(pid).kind === 'run') throw new ApiError(409, `${pid} is a background run, it has no screen`)
      return { ok: true }
    },
    async stopRun(run) {
      const a = dispatch().agents.find((x) => x.run_id === run)
      if (!a) throw new ApiError(404, `no running dispatch run ${run}`)
      drop(a.pid)
      return reply('run-stop', run, { account: a.account, project: a.project })
    },
    async retryRun(run) {
      const d = dispatch()
      const f = (d.finished ?? []).find((x) => x.run_id === run)
      if (!f) throw new ApiError(404, `no finished run "${run}"`)
      if (d.slots.busy >= d.slots.max) throw new ApiError(409, `too_many_runs: ${d.slots.busy} runs already running`)
      const id = `r${String(d.agents.length).padStart(7, '0')}`
      const account = f.account ?? 'work'
      set('dispatch', {
        ...d,
        slots: { ...d.slots, busy: d.slots.busy + 1 },
        finished: (d.finished ?? []).filter((x) => x !== f),
        agents: [...d.agents, { kind: 'run', pid: 9500 + d.agents.length, account, project: f.project, cwd: `/src/${f.project}.wt/${f.label ?? run}`, run_id: id, label: f.label ?? run, title: f.label ?? run, state: 'working', started_at: now.toISOString() }],
      })
      return reply('run-retry', run, { account, project: f.project, run_id: id, message: `retried ${run} as ${id}` })
    },
    async continueRun(run) {
      const d = dispatch()
      const f = (d.finished ?? []).find((x) => x.run_id === run)
      if (!f) throw new ApiError(404, `no finished run "${run}"`)
      if (f.status !== 'budget') throw new ApiError(409, `run ${run} is ${f.status}; only a run cut by its budget continues`)
      if (d.slots.busy >= d.slots.max) throw new ApiError(409, `too_many_runs: ${d.slots.busy} runs already running`)
      const id = `r${String(d.agents.length).padStart(7, '0')}`
      set('dispatch', {
        ...d,
        slots: { ...d.slots, busy: d.slots.busy + 1 },
        finished: (d.finished ?? []).filter((x) => x !== f),
        agents: [...d.agents, { kind: 'run', pid: 9500 + d.agents.length, account: f.account ?? 'work', project: f.project, cwd: `/src/${f.project}`, run_id: id, label: f.label ?? run, title: f.label ?? run, state: 'working', started_at: now.toISOString() }],
      })
      const rows = data.work as WorkItem[]
      set('work', rows.map((x) => (x.kind === 'run' && x.source.ref === run ? { ...x, id: `run:${id}`, state: 'working', why: undefined, since: now.toISOString(), source: { ...x.source, ref: id } } : x)))
      return reply('run-continue', run, { project: f.project, run_id: id, message: `continued ${run} as ${id}` })
    },
    async dismissRun(run) {
      const d = dispatch()
      const f = (d.finished ?? []).find((x) => x.run_id === run)
      if (!f) throw new ApiError(404, `no finished run "${run}"`)
      set('dispatch', { ...d, finished: (d.finished ?? []).map((x) => (x === f ? { ...x, dismissed: true } : x)) })
      // Keep local (item_391): a run waiting on a push files done "kept local".
      const work = data.work as WorkItem[]
      if (work.some((x) => x.kind === 'run' && x.source.ref === run && x.push)) {
        set('work', work.map((x) => (x.kind === 'run' && x.source.ref === run ? { ...x, state: 'done', why: 'kept local', push: undefined } : x)))
      }
      if (work.some((x) => x.kind === 'run' && x.source.ref === run && x.land)) {
        set('work', work.map((x) => (x.kind === 'run' && x.source.ref === run ? { ...x, state: 'done', why: `kept on ${x.land?.branch}`, land: undefined } : x)))
      }
      return reply('run-dismiss', run, { account: f.account ?? undefined, project: f.project, message: `dismissed ${run}` })
    },
    // item_391: a Push files the run done at once; the core refuses main of a work repo.
    async pushRun(run) {
      const work = data.work as WorkItem[]
      const w = work.find((x) => x.kind === 'run' && x.source.ref === run)
      if (!w) throw new ApiError(404, `no finished run "${run}"`)
      if (!w.push) throw new ApiError(409, `run "${run}" has nothing to push`)
      if (!w.push.allowed) throw new ApiError(403, w.why ?? 'push refused')
      const { remote, branch } = w.push
      set('work', work.map((x) => (x === w ? { ...x, state: 'done', why: 'pushed', push: undefined } : x)))
      return reply('run_push', run, { project: w.project, message: `pushed ${branch} to ${remote}` })
    },
    // item_499: the fixture lands at once; the core answers 202 and lands in the background.
    async landRun(run) {
      const work = data.work as WorkItem[]
      const w = work.find((x) => x.kind === 'run' && x.source.ref === run)
      if (!w) throw new ApiError(404, `no finished run "${run}"`)
      if (!w.land) throw new ApiError(w.push || w.open_mr ? 403 : 409, `run "${run}" has nothing to land`)
      const { branch, main } = w.land
      set('work', work.map((x) => (x === w ? { ...x, state: 'done', why: `run done, landed on ${main}`, land: undefined } : x)))
      return reply('run_land', run, { project: w.project, message: `landing ${branch} on ${main}` })
    },
    // Rescue (item_366): the same sessions the Ops row counts, moved to the account picked.
    async rescuePreview(account) {
      return rescueOf(account)
    },
    async rescue(account, to, ids) {
      const all = rescueOf(account).sessions
      if (!ids.length || ids.some((x) => !all.some((c) => c.id === x))) throw new ApiError(409, `no such cut session on ${account}`)
      const body = data.sessions as { sessions: Resumable[] }
      set('sessions', { ...body, sessions: body.sessions.map((r) => (ids.includes(r.conversation_id) ? { ...r, relaunched: { to } } : r)) })
      const d = dispatch()
      set('dispatch', { ...d, agents: d.agents.map((a) => (a.session_id && ids.includes(a.session_id) && a.state === 'limit' ? { ...a, account: to, state: 'working', reset_at: undefined } : a)) })
      return reply('rescue', account, { account: to, message: `moved ${ids.length} session${ids.length === 1 ? '' : 's'} from ${account} to ${to}` })
    },
    async resume(id, account) {
      const rows = (data.sessions as { sessions: Array<{ conversation_id: string; account: string; project: string }> }).sessions
      const r = rows.find((x) => x.conversation_id === id)
      if (!r) throw new ApiError(404, `no session "${id}"`)
      return reply('resume', id, { account: account ?? r.account, project: r.project, message: `resumed ${r.project}` })
    },
    // A headless start (item_188): the session shows up at once with its tmux session.
    async start(s) {
      const d = dispatch()
      const account = s.account ?? 'main'
      const tmux = `crow-${s.project}-${String(d.agents.length).padStart(6, '0')}`
      set('dispatch', {
        ...d,
        agents: [...d.agents, { kind: 'session', pid: 8000 + d.agents.length, account, project: s.project, cwd: `/src/${s.project}`, state: 'working', started_at: now.toISOString(), last_prompt: s.prompt ?? null, tmux }],
      })
      return reply('start', s.project, { text: s.prompt, account, project: s.project, message: `started ${s.project} on ${account}, running in Nest`, tmux })
    },
    // item_330: the prompt crow-start-item builds, from the ref alone.
    async itemPrompt(project, ref) {
      const short = /^item_\d+/.exec(ref)?.[0]
      if (!short) throw new ApiError(400, `${ref}: not a backlog item ref`)
      const title = ref.slice(short.length + 1).replace(/_/g, ' ') || short
      const path = `logics/backlog/${ref}.md`
      return { project, ref, short, title, status: 'Ready', request: '', path,
        prompt: `Build ${short} (${title}) from its backlog doc ${path}. Read local/owner-prefs.md first. Use the implement-task skill: build it per its acceptance criteria, validate, record the outcome on the item and close it out.` }
    },
    async startItem(project, ref, account) {
      const p = await this.itemPrompt(project, ref)
      const r = await this.start({ project, account, prompt: p.prompt })
      return { ...r, message: `${r.message}; ${p.short} In progress` }
    },
    // item_329: pin or unpin a card's health like crow-portfolio (7 days, 409 with no pin).
    async pinHealth(project, health, reason) {
      const pf = data.portfolio as { projects: { name: string; health: { value: string; reason?: string; pinned_until?: string } }[] }
      const c = pf.projects.find((p) => p.name === project)
      if (!c) throw new ApiError(400, `no project ${project}`)
      const until = new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10)
      set('portfolio', { ...pf, projects: pf.projects.map((p) => (p === c ? { ...p, health: { value: health, reason, pinned_until: until } } : p)) })
      return reply('pin', `${project} ${health}`, { text: reason, project, message: `${project} pinned ${health} until ${until}` })
    },
    async unpinHealth(project) {
      const pf = data.portfolio as { projects: { name: string; health: { value: string; reason?: string; pinned_until?: string } }[] }
      const c = pf.projects.find((p) => p.name === project)
      if (!c?.health.pinned_until) throw new ApiError(409, `${project} has no pinned health`)
      set('portfolio', { ...pf, projects: pf.projects.map((p) => (p === c ? { ...p, health: { value: 'no date', reason: 'pin removed', pinned_until: '' } } : p)) })
      return reply('unpin', project, { project, message: `${project} unpinned` })
    },
    async dispatch(r) {
      const d = dispatch()
      if (d.slots.busy >= d.slots.max) throw new ApiError(409, `too_many_runs: ${d.slots.busy} runs already running`)
      const run = `f${String(d.agents.length).padStart(7, '0')}`
      const pid = 9000 + d.agents.length
      set('dispatch', {
        ...d,
        slots: { ...d.slots, busy: d.slots.busy + 1 },
        agents: [...d.agents, { kind: 'run', pid, account: r.account ?? 'work', project: r.project, cwd: `/src/${r.project}.wt/${r.label}`, run_id: run, label: r.label, title: r.prompt, state: 'working', started_at: now.toISOString() }],
      })
      return reply('dispatch', r.project, { text: r.prompt, account: r.account ?? 'work', project: r.project, run_id: run, message: `dispatched run ${run}` })
    },
    async mail(id, verb) {
      const t = data.today as { important: Array<{ id: string }>; flagged: Array<{ id: string }> }
      if (![...t.important, ...t.flagged].some((m) => m.id === id)) throw new ApiError(404, `no mail ${id}`)
      set('today', { ...t, important: t.important.filter((m) => m.id !== id), flagged: t.flagged.filter((m) => m.id !== id) })
      return reply(verb, id)
    },
    async mailThread(id) {
      const t = data.today as { important: Array<{ id: string; subject: string; from?: string }>; flagged: Array<{ id: string; subject: string; from?: string }> }
      const m = [...t.important, ...t.flagged].find((x) => x.id === id)
      if (!m) throw new ApiError(404, `no mail ${id}`)
      const who = m.from ?? 'Sender'
      const addr = `${who.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`
      return {
        subject: `Re: ${m.subject}`,
        messages: [
          { at: '2026-12-02T16:40:00Z', from: who, address: addr, to: 'Owner', cc: 'Ops',
            body: [
              'Bonjour,', `Petit rappel sur « ${m.subject} ». Il nous faut ta validation avant vendredi :`, '  *', 'montant 4 200 € HT', '  *', 'échéance le 06/12',
              'Le détail est ici : https://example.com/contrats/2026-12', 'Merci,', who, '', '',
              '________________________________', `De : ${who} <${addr}>`, 'Envoyé : jeudi 27 novembre 2026 10:02', 'À : Owner <owner@example.com>', `Objet : ${m.subject}`, '',
              'Bonjour,', `Peux-tu valider « ${m.subject} » ? Le document est en pièce jointe.`, 'Bonne journée,', who,
            ].join('\n') },
          { at: '2026-11-28T09:12:00Z', from: 'Owner', address: 'owner@example.com', to: who, cc: '',
            body: `Bonjour,\n\nJe regarde ça la semaine prochaine.\n\n> Le 27/11, ${who} a écrit :\n> Peux-tu valider « ${m.subject} » ?\n\nBonne journée` },
        ],
      }
    },
    async mailDraft(id, text, all) {
      const t = data.today as { important: Array<{ id: string }>; flagged: Array<{ id: string }> }
      if (![...t.important, ...t.flagged].some((m) => m.id === id)) throw new ApiError(404, `no mail ${id}`)
      if (!text.trim()) throw new ApiError(400, 'text: the reply is empty')
      return reply('draft', id, { text, message: `draft saved in Outlook Drafts${all ? ' (reply all)' : ''}, nothing sent` })
    },
    async routine(unit, verb, account) {
      if (!/^crow-[a-z0-9-]+\.timer$/.test(unit)) throw new ApiError(404, `no routine ${unit}`)
      return reply(`routine_${verb}`, unit, account ? { account } : {})
    },
    async afkRead(id) {
      return { id, text: afkJobs.get(id) ?? `# ${id}\n\nRead the open items and fix the first one.\n` }
    },
    async afkSave(id, text) {
      afkJobs.set(id, text)
      return reply('afk_edit', id)
    },
    async afkSkip(id) {
      afkJobs.delete(id)
      return reply('afk_skip', id)
    },
    async module(brick, action, item) {
      return reply('module_action', `${brick}/${action}`, item ? { text: item } : {})
    },
    ...fixtureReviews(reply),
  }
}

// MR reviews (item_301): an in-memory findings store per MR with crow-review-run's rules.
// A start finishes at once on 242 (the reviews.json fixture) and on any other MR with no finding.
const DECIDED: Record<Exclude<Decision, 'pending'>, FindingState> = { accept: 'accepted', refuse: 'refused', edit: 'edited', chat: 'chat' }
function fixtureReviews(reply: (action: string, target: string, extra?: Partial<LiveReply>) => LiveReply) {
  const seed = stateReviews as unknown as Record<string, Review>
  const store = new Map<string, Review>(Object.entries(seed).map(([k, v]) => [k, structuredClone(v)]))
  const key = (r: ReviewRef) => `${r.repo}!${r.number}`
  const got = (r: ReviewRef) => {
    const v = store.get(key(r))
    if (!v?.review) throw new ApiError(409, `no review for ${key(r)}: start one first`)
    return v
  }
  const hash = (a: Omit<ReviewAction, 'hash'>) => [...JSON.stringify([a.cmd, a.text])].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(12, '0').slice(-12)
  const pushOf = (r: ReviewRef): ReviewAction | null => {
    const v = store.get(key(r))
    const ap = v?.apply
    if (!v?.review || v.review.mode === 'peer' || ap?.state !== 'done' || !ap.commit || ap.pushed) return null
    const a = { id: 'push', kind: 'push' as const, title: `Push ${ap.commit.slice(0, 8)} to origin/review`, text: 'fix[PY]: apply the review fixes',
      warnings: ap.warnings ?? [], cmd: ['git', '-C', '/repo.wt/review', 'push', 'origin', `${ap.commit}:refs/heads/review`] }
    return { ...a, hash: hash(a) }
  }
  const actions = (r: ReviewRef): ReviewAction[] => {
    const v = store.get(key(r))
    if (!v?.review || v.review.mode !== 'peer') return []
    const posts = v.findings.filter((f) => (f.state === 'accepted' || f.state === 'edited') && !f.posted && postText(f)).map((f) => {
      const where = f.path && f.line ? `${f.path}:${f.line}` : `${r.repo} !${r.number}`
      const a = { id: `post-${f.id}`, kind: 'comment' as const, title: `Comment ${f.id} on ${where}`, text: postText(f), warnings: [], cmd: ['glab', 'api', 'discussions', where] }
      return { ...a, hash: hash(a) }
    })
    // Once every comment is out, the review ends: approve or wait on the author (crow-review-run finish_actions).
    if (posts.length || v.review.finished || !v.findings.some((f) => f.posted)) return posts
    const block = verdictOf(v).blocking
    return [
      { id: 'approve', kind: 'approve' as const, title: `Approve ${r.repo} !${r.number}`, text: '', warnings: block.length ? [`${block.join(', ')} ${block.length === 1 ? 'is' : 'are'} blocking`] : [],
        cmd: ['glab', 'api', '-X', 'POST', `projects/${encodeURIComponent(r.repo)}/merge_requests/${r.number}/approve`] },
      { id: 'wait', kind: 'wait' as const, title: 'Wait on the author', text: 'The comments are posted. The MR comes back when the author pushes.', warnings: [], cmd: [] },
    ].map((a) => ({ ...a, hash: hash(a) }))
  }
  return {
    async review(r: ReviewRef) {
      return structuredClone(store.get(key(r)) ?? EMPTY_REVIEW)
    },
    async reviewStart(s: ReviewStart) {
      const v = store.get(key(s))
      if (v?.review?.state === 'running') throw new ApiError(409, `a review of ${key(s)} is already running`)
      if (!v) store.set(key(s), { ...structuredClone(EMPTY_REVIEW), review: { id: `r${s.number}`, state: 'done', mode: s.mode, summary: 'Nothing to flag.' } })
      return reply('review_start', key(s), { message: `review of ${key(s)} started (${s.mode})` })
    },
    async reviewDecide(r: ReviewRef, finding: string, decision: Decision, note?: string) {
      const f = got(r).findings.find((x) => x.id === finding)
      if (!f) throw new ApiError(409, `no finding ${finding}`)
      if ((decision === 'edit' || decision === 'chat') && !note?.trim()) throw new ApiError(409, `${decision} needs a note`)
      f.state = decision === 'pending' ? 'pending' : DECIDED[decision]
      f.note = note ?? ''
      return reply('review_decide', `${key(r)} ${finding}`, { text: decision, message: `${finding} ${f.state}` })
    },
    async reviewApply(r: ReviewRef) {
      const v = got(r)
      v.apply = { id: `a${r.number}`, state: 'done', commit: '4f2c9e1a7b' }
      for (const f of v.findings) if ((f.state === 'accepted' || f.state === 'edited') && f.fix) f.apply = { status: 'fixed' }
      return reply('review_apply', key(r), { message: 'fixes applied in the review worktree' })
    },
    async reviewActions(r: ReviewRef) {
      return actions(r)
    },
    // The review commit (item_315): one fake file and patch; the push until it is out.
    async reviewCommit(r: ReviewRef): Promise<ReviewCommit> {
      const ap = got(r).apply
      const sha = ap?.commit ?? ''
      return { commit: sha, subject: sha ? 'fix[PY]: apply the review fixes' : '', warnings: ap?.warnings ?? [], pushed: ap?.pushed ?? null,
        files: sha ? [{ path: 'src/handler.py', added: '4', removed: '2' }] : [],
        patch: sha ? 'diff --git a/src/handler.py b/src/handler.py\n--- a/src/handler.py\n+++ b/src/handler.py\n@@ -10,4 +10,6 @@\n def handle(event):\n-    box = event["box"]\n+    box = event.get("box")\n+    if not box:\n+        return None\n     return run(box)\n' : '',
        push: pushOf(r) }
    },
    async reviewAct(r: ReviewRef, id: string, h: string) {
      const p = pushOf(r)
      if (id === 'push' && p) {
        if (p.hash !== h) throw new ApiError(409, 'push changed since you read it: check the commit again')
        got(r).apply!.pushed = { commit: got(r).apply!.commit, at: new Date().toISOString() }
        return reply('review_act', `${key(r)} push`, { text: h, message: `pushed ${p.title.slice(5, 13)}` })
      }
      const a = actions(r).find((x) => x.id === id)
      if (!a) throw new ApiError(409, `no pending action ${id}`)
      if (a.hash !== h) throw new ApiError(409, `${id} changed since you read it: check the text again`)
      if (a.kind === 'approve' || a.kind === 'wait') {
        got(r).review!.finished = { as: a.kind === 'approve' ? 'approved' : 'waiting', at: new Date().toISOString() }
        return reply('review_act', `${key(r)} ${id}`, { text: h, message: a.kind === 'approve' ? 'approved' : 'waiting on the author' })
      }
      const f = got(r).findings.find((x) => `post-${x.id}` === id)!
      f.posted = { at: new Date().toISOString(), text: a.text }
      return reply('review_act', `${key(r)} ${id}`, { text: h, message: `posted ${f.id.toUpperCase()}` })
    },
  }
}

// Demo bricks for dev (?bricks): mail, forge and team off, one user brick with a list
// section and two actions on Desk.
export interface FixtureBricks { modules: Modules; sections: Record<string, unknown> }

export const DEMO_BRICKS: FixtureBricks = {
  modules: {
    contract_version: 1,
    version: 'demo',
    errors: [],
    modules: [
      { name: 'core-api', on: true, user: false, sections: ['sessions'], nest: {}, deck: { pages: [], boxes: [] } },
      { name: 'forge', on: false, user: false, sections: ['mrs'], nest: { sections: [{ id: 'mrs', page: 'mrs', source: 'mrs' }] }, deck: { pages: ['MRs'], boxes: ['mrs'] } },
      { name: 'mail', on: false, user: false, sections: ['today'], nest: { sections: [{ id: 'today', page: 'home', source: 'today' }] }, deck: { pages: [], boxes: ['today'] } },
      { name: 'team', on: false, user: false, sections: ['checks'], nest: {}, deck: { pages: [], boxes: ['checks'] } },
      {
        name: 'notes', on: true, user: true, sections: ['notes'], deck: { pages: [], boxes: [] },
        nest: { sections: [{ id: 'notes', page: 'desk', source: 'notes', title: 'Notes', view: 'list', actions: [
          { id: 'done', label: 'Done', confirm: true, row: true },
          { id: 'sweep', label: 'Sweep' },
        ] }] },
      },
    ],
  },
  sections: {
    notes: { items: [
      { id: 'n-1', title: 'Renew the domain', detail: 'circle registrar, auto-renew off', meta: 'due 28/11' },
      { id: 'n-2', title: 'Send the WSL notes to Paul', meta: 'today' },
      { id: 'n-3', title: 'Read the brick ADR again' },
    ] },
  },
}

const afkJobs = new Map<string, string>()

// The board chat (chat-cover): a user turn, folded tools, a list reply, a question.
const at = (hm: string) => `2026-11-09T${hm}:00+01:00`
const tool = (id: string, hm: string, name: string): Entry[] => [
  { at: at(hm), id: `${id}c`, role: 'tool', text: '', tool_name: name, tool_summary: 'Call recorded' },
  { at: at(hm), id: `${id}r`, role: 'tool', text: '', tool_name: name, tool_summary: 'Result recorded' },
]
export const CHAT: Entry[] = [
  { at: at('15:58'), id: 'e1', role: 'user', text: 'basically i want to be able to chat with you easily from the phone, not the diffs, all the text' },
  ...tool('t1', '15:58', 'Read'), ...tool('t2', '15:58', 'Bash'), ...tool('t3', '15:59', 'Read'), ...tool('t4', '15:59', 'Bash'),
  { at: at('15:59'), id: 'e2', role: 'assistant', text: 'Clear. On the phone you get every word I write, no diffs or logs.\n\nWhat changes:\n- Tap a session: its chat opens\n- Replies show in full, line breaks kept\n- Tool calls fold to one line, tap to open\n- The box at the bottom talks to that session' },
  { at: at('16:01'), id: 'e3', role: 'user', text: 'show me how it looks in nest' },
  ...['Bash', 'Read', 'Edit', 'Bash', 'Read', 'Edit', 'Bash', 'Read', 'Edit'].flatMap((n, i) => tool(`u${i}`, '16:02', n)),
  { at: at('16:06'), id: 'e4', role: 'assistant', text: 'Agenda modern is updated: reminder card, +38 -6.\n\n| Screen | State | Diff | Theme | Notes |\n|---|---|--:|---|---|\n| Agenda | **built** | +38 -6 | modern | reminder card, next meeting pinned at the top of the day column |\n| Reports | open | 0 | modern | waits for the Agenda publish |\n\nPublish now or continue with Reports?' },
  { at: at('16:08'), id: 'e5', role: 'assistant', text: 'Render of the new card, laptop and phone:\n\n![Agenda laptop](/home/user/vault/CR-0W/Research/agenda/agenda-laptop-dark.png)\n`/home/user/vault/CR-0W/Research/agenda/agenda-phone-dark.png`\n\nNotes in /home/user/vault/CR-0W/Research/agenda/notes.md' },
]

// Pages over one in-memory list per target: the cursor is the count already read.
function fixtureChats(known: (t: ChatTarget) => void) {
  const chats = new Map<string, Entry[]>()
  const list = (t: ChatTarget) => {
    known(t)
    const k = chatKey(t)
    let l = chats.get(k)
    if (!l) chats.set(k, (l = [...CHAT]))
    return l
  }
  const page = async (t: ChatTarget, p: PageAsk): Promise<ConversationPage> => {
    const l = list(t)
    let from = Math.max(0, l.length - (p.tail ?? 50))
    let to = l.length
    if (p.cursor) from = Number(p.cursor)
    else if (p.before) [from, to] = [Math.max(0, Number(p.before) - 50), Number(p.before)]
    return {
      account: 'rk1', conversation_id: 'fixture', entries: l.slice(from, to),
      next_cursor: String(l.length), before_cursor: from > 0 ? String(from) : undefined, has_more: from > 0,
    }
  }
  const said = (pid: number, text: string, now: Date) => list({ pid }).push({ at: now.toISOString(), id: `s${Math.random()}`, role: 'user', text })
  return { page, said }
}

// The exchange the desk-rail-a board draws (item_176).
const BUTLER_SEED: ButlerMsg[] = [
  { seq: 1, ts: '2026-11-09T14:20:00Z', role: 'you', text: 'Start a review of !224 lambda', surface: 'nest' },
  { seq: 2, ts: '2026-11-09T14:20:00Z', role: 'crow', text: 'Review mission started for !224, Sir. It runs on main.', account: 'main',
    chips: [{ label: 'Open mission', href: '/missions/20261109-build-mr-pipeline-badge' }] },
  { seq: 3, ts: '2026-11-09T14:31:00Z', role: 'you', text: "What's running?", surface: 'nest' },
  { seq: 4, ts: '2026-11-09T14:31:00Z', role: 'crow', text: 'Two sessions and one run. S1 Nest waits on you for a Bash approval. The infra push run failed: token rotation.', account: 'main',
    chips: [{ label: 'Open S1', href: '/desk' }, { label: 'Allow in Inbox', href: '/inbox' }, { label: 'Show failure', href: '/missions/20261109-fix-push-token-refresh' }] },
  { seq: 5, ts: '2026-11-09T14:33:00Z', role: 'you', text: 'Why did the token rotation fail?', surface: 'nest' },
  { seq: 6, ts: '2026-11-09T14:33:00Z', role: 'tool', text: 'read run log · infra push · 2 files' },
  { seq: 7, ts: '2026-11-09T14:34:00Z', role: 'crow', text: 'The refresh call got a 401. The deploy key expired yesterday at 18:00. A new key in the vault fixes it; the run can retry after that.', account: 'main',
    chips: [{ label: 'Show failure', href: '/missions/20261109-fix-push-token-refresh' }] },
  { seq: 8, ts: '2026-11-09T14:36:00Z', role: 'you', text: 'ok rotate it and retry', surface: 'nest' },
  { seq: 9, ts: '2026-11-09T14:36:00Z', role: 'crow', text: 'That needs your OK on infra. I put the request in your Inbox.', account: 'main',
    chips: [{ label: 'Allow in Inbox', href: '/inbox' }] },
  { seq: 10, ts: '2026-11-09T14:40:00Z', role: 'you', text: 'what is left for today?', surface: 'nest' },
  { seq: 11, ts: '2026-11-09T14:40:00Z', role: 'crow', text: '**Three things this afternoon**\n\n1. The management weekly at 15:00, its prep is ready.\n2. Two reviews wait on you: `!226` and `!231`.\n3. Sprint planning prep is due at 17:30.\n\nThe reviews come first; both are small.', account: 'main',
    chips: [{ label: 'Open prep', href: '/agenda' }, { label: 'Open reviews', href: '/mrs' }] },
  // item_415: supervisor asks announced once. A small one answers here, a big one opens the Inbox.
  { seq: 12, ts: '2026-11-09T15:05:00Z', role: 'ask', text: 'k-nest: Which branch lands first: the home screen or the theme fix?',
    ask: { id: '20261109-nest-merge-order', child: 'k-nest', project: 'nest', question: 'Which branch lands first: the home screen or the theme fix?',
      options: ['Theme fix', 'Home screen', 'Hold both'], recommend: 2 } },
  { seq: 13, ts: '2026-11-09T15:06:00Z', role: 'ask', text: 'k-nest: Desk: strip or Now block? Two layouts for the top of the Desk.',
    ask: { id: '20261109-now-block', child: 'k-nest', project: 'cr-0w', question: 'Desk: strip or Now block? Two layouts for the top of the Desk.', options: ['Strip', 'Now block'], big: true },
    chips: [{ label: 'Open inbox', href: '/inbox' }] },
]

// A drawn stand-in for a mockup image: one hue per option, the file name as caption.
const HUE: Record<string, number> = { A: 200, B: 150, C: 30 }
// A review row's doc (item_354): a report with headings, lists, a table and code, and one PDF.
const FIXTURE_PDF = 'data:application/pdf;base64,JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA1OTUgODQyXSAvQ29udGVudHMgNCAwIFIgL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgNSAwIFIgPj4gPj4gPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCAxMTcgPj4Kc3RyZWFtCkJUIC9GMSAyNCBUZiA2MCA3NjAgVGQgKFBpcGVsaW5lIGJhZGdlIHNwZWMpIFRqIC9GMSAxMiBUZiAwIC0zMCBUZCAoRml4dHVyZSBQREYgZm9yIHRoZSBOZXN0IEluYm94IGRvYyB2aWV3ZXIuKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCjUgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTE1IDAwMDAwIG4gCjAwMDAwMDAyNDEgMDAwMDAgbiAKMDAwMDAwMDQwOSAwMDAwMCBuIAp0cmFpbGVyCjw8IC9TaXplIDYgL1Jvb3QgMSAwIFIgPj4Kc3RhcnR4cmVmCjQ3OQolJUVPRgo='
// Blob URLs: Chrome refuses data: PDFs in a frame.
const blobs = new Map<string, string>()
function blobUrl(key: string, make: () => Blob): string {
  if (typeof URL.createObjectURL !== 'function') return ''
  let u = blobs.get(key)
  if (!u) { u = URL.createObjectURL(make()); blobs.set(key, u) }
  return u
}
// The crow asks the fixtures can answer (item_350, item_381).
const ASK_QUESTIONS: Record<string, GateQuestion> = {
  '20261204-home-hero': {
    id: 'q1', text: 'Home hero: which board?', blocking: false, recommended: '2', multi: false, other: true,
    choices: [
      { id: '1', label: 'Quiet line', note: 'One muted line under the logo.' },
      { id: '2', label: 'Top bar', note: 'Full-width bar, hatched.' },
      { id: '3', label: 'Card', note: 'Card under the hero.' },
      { id: '4', label: 'Side rail', note: 'Status in a left rail.' },
    ],
  },
  '20261109-now-block': {
    id: 'q1', text: 'Desk: strip or Now block?', blocking: false, recommended: '2', multi: false, other: true,
    choices: [
      { id: '1', label: 'Strip', note: 'One line over the columns.' },
      { id: '2', label: 'Now block', note: 'A block on top with the live session and its next step.' },
    ],
  },
  '20261109-rail-density': {
    id: 'q1', text: 'Rail density: which board?', blocking: false, recommended: '1', multi: false, other: true,
    choices: [
      { id: '1', label: 'Compact', note: 'Icons with counts.' },
      { id: '2', label: 'Labelled', note: 'Icons, labels and counts.' },
    ],
  },
}
const ASK_ANSWERS: Record<string, GateAnswer> = {
  '20261109-rail-density': { picks: ['2'], notes: [''], note: 'Keep the counts on the right.', at: '2026-11-09T13:21:00+01:00', surface: 'nest', delivery: 'sent' },
}

export function fixtureDocUrl(item: string, path?: string): string {
  // An ask's boards are 2000x1250 images, to check the 1:1 zoom (item_350).
  if (path && /\.(png|jpe?g|webp|svg)$/i.test(path)) return fixtureImage(path, 2000, 1250)
  if (path?.endsWith('.pdf')) return blobUrl('pdf', () => new Blob([Uint8Array.from(atob(FIXTURE_PDF.split(',')[1]), (c) => c.charCodeAt(0))], { type: 'application/pdf' }))
  return blobUrl(`${item}:${path ?? ''}`, () => new Blob([fixtureDoc(item, path)], { type: 'text/markdown' }))
}
export function fixtureDoc(item: string, path?: string): string {
  // The report beside an ask's boards (item_395): what was asked and why.
  if (path?.endsWith('brief.md')) return `# Home hero status line

Four layouts for the line under the logo on Home. Each one shows the same data: open missions,
reviews waiting and the next meeting.

## What to look at

- How fast the line reads from across the room.
- Whether the count still fits at phone width.
- B is recommended: one line, counts first.
`
  return `# Pipeline badge on the MR row

Version 1 of \`${item}\`${path ? `, ${path}` : ''}.

\`\`\`crow
contract: 1
verdict: ready
\`\`\`

## What changed

- The MR row shows the last pipeline as a badge: passed, failed, running.
- A failed badge links to the failing job.
- Nothing changes on the phone list.

## States

| State | Colour | Link |
|---|---|---|
| passed | green | pipeline |
| failed | red | failing job |
| running | amber | pipeline |

## Check

\`\`\`
npm test -- MrRow
npm run build
\`\`\`

## Rollout

The badge ships behind no flag. The MR list already polls every 30 seconds, so a pipeline that changes state shows within half a minute without a reload.

Projects without CI show no badge at all. The row keeps its current height, so the list does not jump when the first pipeline lands.

## Risks

A project with many pipelines per MR could show a stale badge when the API pages results. The row reads the newest pipeline of the source branch only, which matches what the forge shows on the MR page.

Rate limits stay the same: the pipeline comes back in the same call as the MR list, no extra request per row.

A long job name such as \`build-and-test-everything-on-every-supported-runtime-target\` must wrap inside the row and never push the page sideways.

## Follow-ups

- A tooltip with the failing stage name.
- The same badge on the phone list once the row has room.
- A filter for MRs with a failed pipeline.

### Open question

Should a **cancelled** pipeline show a grey badge or none?
`
}

export function fixtureImage(path: string, w?: number, hgt?: number): string {
  const name = (path.split('/').pop() ?? path).replace(/\.[a-z]+$/i, '')
  const letter = /(?:^|[-_])([A-Z])(?:[-_]|$)/.exec(name)?.[1] ?? 'A'
  const h = HUE[letter] ?? 280
  const dark = /dark/.test(name)
  const size = w && hgt ? ` width="${w}" height="${hgt}"` : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"${size}>`
    + `<rect width="640" height="400" fill="hsl(${h} 35% ${dark ? 10 : 22}%)"/>`
    + `<rect x="40" y="40" width="560" height="56" rx="8" fill="hsl(${h} 60% ${dark ? 30 : 45}%)"/>`
    + `<rect x="40" y="120" width="340" height="240" rx="8" fill="hsl(${h} 40% ${dark ? 16 : 30}%)"/>`
    + `<rect x="400" y="120" width="200" height="110" rx="8" fill="hsl(${h} 50% ${dark ? 22 : 38}%)"/>`
    + `<text x="400" y="290" font-family="sans-serif" font-size="22" fill="hsl(${h} 30% 85%)">${name}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export function fixtureSource(missions: Mission[] = MISSIONS, inbox: InboxItem[] = INBOX, now: Date = NOW, agenda: AgendaEvent[] = AGENDA, live: LiveData = LIVE, bricks?: FixtureBricks): DataSource {
  const data: LiveData = structuredClone(live)
  // One body object per section version, so unchanged sections keep their reference.
  const bodies = new Map<SectionName, SectionBody>()
  const section = async (name: SectionName) => {
    if (!(name in data)) return NO_SECTION
    let b = bodies.get(name)
    if (!b) bodies.set(name, (b = { data: data[name], stale: false, updated_at: now.toISOString() }))
    return b
  }
  const brickBodies = new Map(Object.entries(bricks?.sections ?? {}).map(([k, v]): [string, SectionBody] => [k, { data: v, stale: false, updated_at: now.toISOString() }]))
  const rec = { missions, inbox, answers: structuredClone(ASK_ANSWERS) }
  const ops = { queue: structuredClone((stateOps as unknown as Ops).queue) }
  const busy = (n: number) => {
    const d = data.dispatch as Dispatch
    data.dispatch = { ...d, slots: { ...d.slots, busy: d.slots.busy + n } }
    bodies.delete('dispatch')
  }
  const actions = { ...fixtureActions(data, bodies, now), ...missionActions(rec, now), ...queueActions(ops, busy, now) }
  const chats = fixtureChats((t) => {
    if ('pid' in t && !(data.dispatch as Dispatch | undefined)?.agents.some((a) => a.pid === t.pid)) throw new ApiError(404, `no live session with pid ${t.pid}`)
    if ('mission' in t && !rec.missions.some((m) => m.id === t.mission)) throw new ApiError(404, 'no mission')
  })
  let usage: UsageData | null = null
  const send = actions.send
  actions.send = async (pid, text) => {
    const r = await send(pid, text)
    chats.said(pid, text, now)
    return r
  }
  return {
    missions: async () => rec.missions,
    mission: async (id) => rec.missions.find((m) => m.id === id),
    // The filters plan asks three questions (item_423): two choices, one free text; other
    // missions carry no options.
    questions: async (id, version) => id === '20261109-build-inbox-filters' && version === 1 ? [{
      id: 'q1', text: 'Keep the filter in the URL?', blocking: true, recommended: 'url',
      choices: [{ id: 'url', label: 'In the URL. A shared link opens the same filter.' }, { id: 'local', label: 'In local storage. URLs stay short.' }],
    }, {
      id: 'q2', text: 'Which filter opens first?', blocking: false, recommended: 'state',
      choices: [{ id: 'state', label: 'State' }, { id: 'project', label: 'Project' }, { id: 'source', label: 'Source' }],
    }, {
      id: 'q3', text: 'Anything to leave out of v1?', blocking: false,
    }] : [],
    // The home hero ask offers four boards (item_350).
    // Two-board asks (item_381): one open, one answered at 13:21.
    askQuestion: async (ask) => { const q = ASK_QUESTIONS[ask]; return q && { ...q, answer: rec.answers[ask] } },
    artifact: (_id, path) => fixtureImage(path),
    docUrl: (item, path) => fixtureDocUrl(item, path),
    // Chat images (item_356): a 1600x1000 render, so the viewer's 1:1 is larger than fit.
    imageUrl: (path) => fixtureImage(path, 1600, 1000),
    docText: async (item, path) => fixtureDoc(item, path),
    inbox: async () => rec.inbox,
    agenda: async () => agenda,
    section,
    conversation: chats.page,
    ops: async (query) => fixtureOps(query, ops.queue),
    run: async (id) => fixtureRun(id),
    changes: async (cwd) => fixtureChanges(cwd),
    usage: async () => (usage ??= usageFixture(now)),
    actions,
    now: () => now,
    butler: fixtureButler(now, BUTLER_SEED),
    supervisor: fixtureButler(now),
    supervisorStatus: async () => fixtureSupervisorStatus(now),
    brief: fixtureBrief(now),
    settings: fixtureSettings(now, FIXTURE_KNOWN, { theme: keptTheme() }),
    ...(bricks && {
      modules: async () => bricks.modules,
      brickSection: async (source: string) => brickBodies.get(source) ?? NO_SECTION,
    }),
  }
}


// In-memory mission actions with the checks of core (internal/mission): exact ids,
// open rows, the version the owner saw, verbs of the row. Each change swaps the array
// so a refetch sees new references.
function missionActions(rec: { missions: Mission[]; inbox: InboxItem[]; answers: Record<string, GateAnswer> }, now: Date): Pick<Actions, MissionActions> {
  const ts = now.toISOString()
  const find = (id: string) => {
    const m = rec.missions.find((x) => x.id === id)
    if (!m) throw new ApiError(404, `no mission "${id}"`)
    return m
  }
  const put = (m: Mission) => { rec.missions = rec.missions.map((x) => (x.id === m.id ? m : x)) }
  const row = (r: InboxItem) => { rec.inbox = rec.inbox.map((x) => (x.id === r.id ? r : x)) }
  return {
    async missionAnswer(mission: string, item: string, verb: InboxVerb, text: string, version: number, words?: string[]) {
      const m = find(mission)
      const id = item.startsWith(`${mission}/`) ? item : `${mission}/${item}`
      const r = rec.inbox.find((x) => x.id === id)
      if (!r) throw new ApiError(404, `no inbox item "${id}"`)
      if (version !== m.version) throw new ApiError(409, `${id}: answered from v${version}, the mission is at v${m.version}`)
      if (r.state !== 'open') throw new ApiError(409, `${id} is ${r.state}`)
      if (!r.verbs.includes(verb)) throw new ApiError(400, `verb "${verb}", want one of ${r.verbs.join(', ')}`)
      row({ ...r, state: 'answered', answered: ts })
      if (!rec.inbox.some((x) => x.mission === mission && x.state === 'open')) put({ ...m, state: 'queued', updated: ts })
      last({ item: id, verb, text, ...(words?.length ? { words } : {}) })
      return { item: id, verb, text, state: 'queued' }
    },
    async missionNote(mission: string, text: string) {
      const m = find(mission)
      if (['done', 'failed', 'cancelled'].includes(m.state)) throw new ApiError(409, `${mission} is ${m.state}; a finished mission takes no note`)
      if (!text.trim()) throw new ApiError(400, `${mission}: empty note`)
      last({ item: `note:${mission}`, verb: 'note', text })
      return { file: 'notes.md', notes: 1 }
    },
    async missionReply(mission: string, text: string, version: number) {
      const m = find(mission)
      const open = rec.inbox.find((x) => x.mission === mission && x.state === 'open' && x.type !== 'fyi')
      if (m.state === 'waiting' && open) throw new ApiError(409, `${mission} waits on ${open.id}; answer that row`)
      if (!['done', 'failed', 'waiting'].includes(m.state)) throw new ApiError(409, `${mission} is ${m.state}; a reply needs a done, failed or parked mission`)
      const n = replyVersion(m)
      if (n < 1) throw new ApiError(409, `${mission} has no run to answer`)
      if (version > 0 && version !== n) throw new ApiError(409, `${mission}: answered from v${version}, the mission is at v${n}`)
      if (!text.trim()) throw new ApiError(400, `${mission}: empty reply`)
      put({ ...m, state: 'queued', updated: ts, incident: undefined })
      last({ item: `reply:${mission}`, verb: 'msg', text })
      return { file: `answers.v${n}.md`, verb: 'msg', state: 'queued' }
    },
    async missionStop(mission: string) {
      const m = find(mission)
      if (m.state !== 'running') throw new ApiError(409, `${mission} is ${m.state}; only a running mission stops`)
      put({ ...m, state: 'waiting', updated: ts, runs: m.runs.map((r) => (r.ended ? r : { ...r, ended: ts, cause: 'stopped' as const })) })
      return find(mission)
    },
    async missionContinue(mission: string) {
      const m = find(mission)
      if (!budgetPaused(m)) throw new ApiError(409, `${mission} is ${m.state}; only a mission paused by its budget continues`)
      put({ ...m, state: 'queued', updated: ts })
      return find(mission)
    },
    async missionCancel(mission: string) {
      const m = find(mission)
      if (!CANCELLABLE.includes(m.state)) throw new ApiError(409, `${mission} is ${m.state} and cannot be cancelled`)
      put({ ...m, state: 'cancelled', updated: ts, runs: m.runs.map((r) => (r.ended ? r : { ...r, ended: ts, cause: 'stopped' as const })) })
      rec.inbox = rec.inbox.map((x) => (x.mission === mission && x.state === 'open' ? { ...x, state: 'dropped' as const } : x))
      return find(mission)
    },
    // A crow ask row (item_348): "ask/<id>", answered with the option numbers or words.
    // Cards (item_349) are kept as is: core composes their text.
    async askAnswer(ask: string, a: string | AskCards) {
      const r = rec.inbox.find((x) => x.id === `ask/${ask}`)
      if (!r) throw new ApiError(404, `no ask "${ask}"`)
      if (r.state !== 'open') throw new ApiError(409, `ask ${ask} is ${r.state}`)
      const text = typeof a === 'string' ? a : JSON.stringify(a)
      if (typeof a === 'string' ? !a.trim() : !a.picks.length && !a.other) throw new ApiError(400, 'answer: want the option numbers or the answer text')
      row({ ...r, state: 'answered', answered: ts })
      if (typeof a !== 'string') rec.answers[ask] = { picks: a.picks.map((x) => String(x.option)), notes: a.picks.map((x) => x.note ?? ''), other: a.other || undefined, note: a.note || undefined, at: ts, surface: 'nest', delivery: 'sent' }
      last({ item: r.id, verb: 'answer', text })
      return { id: ask, state: 'answered', answer: { text, surface: 'nest' } }
    },
    // A work approval (item_175): the answer names the hash of the text shown.
    async approvalAnswer(approval: string, verb: 'approve' | 'reject', hash: string, note: string) {
      const r = rec.inbox.find((x) => x.id === `approval/${approval}`)
      if (!r?.approval) throw new ApiError(404, `no approval "${approval}"`)
      if (r.state !== 'open') throw new ApiError(409, `approval ${approval} is ${r.state}`)
      if (hash !== r.approval.hash) throw new ApiError(409, 'the text changed after it was shown: read it again')
      row({ ...r, state: 'answered', answered: ts })
      return { id: approval, state: 'answered', answer: { text: verb, note, hash, surface: 'nest' } }
    },
    // An AFK decision row (item_353): "afk:<date>:<project>:<n>", answered with the option number.
    async decisionAnswer(decision: string, option: string, note: string, question?: string) {
      const r = rec.inbox.find((x) => x.id === decision)
      if (!r) throw new ApiError(404, `no afk decision "${decision}"`)
      if (r.state !== 'open') throw new ApiError(409, `${decision} is ${r.state}`)
      if (question && question !== r.ask) throw new ApiError(409, 'This row now holds another question.')
      if (!/^[1-9]\d*$/.test(option)) throw new ApiError(400, `${decision}: option "${option}"`)
      row({ ...r, state: 'answered', answered: ts })
      return { decision: { id: decision, state: 'answered' }, note }
    },
    async inboxHide(item: string, question?: string) {
      const r = rec.inbox.find((x) => x.id === item)
      if (!r) throw new ApiError(404, `no inbox item "${item}"`)
      if (r.state !== 'open') throw new ApiError(409, `${item} is ${r.state}`)
      if (question && question !== r.ask) throw new ApiError(409, 'This row now holds another question.')
      row({ ...r, state: 'dropped' })
      return rec.inbox.find((x) => x.id === item)
    },
  }
}

// Queue order over the ops fixture (item_272), with the checks of core (internal/mission/queue.go):
// exact ids, missions only, place 1 or more. Start now runs the mission at once (busy + 1).
function queueActions(ops: { queue: OpsQueued[] }, busy: (n: number) => void, now: Date): Pick<Actions, QueueActions> {
  const missions = () => ops.queue.filter((q) => q.kind === 'mission')
  const at = (id: string) => {
    const i = missions().findIndex((q) => q.id === id)
    if (i < 0) throw new ApiError(ops.queue.some((q) => q.id === id) ? 409 : 404, `${id} is not a queued mission`)
    return i
  }
  const place = (id: string, to: number) => {
    const ms = missions()
    const i = at(id)
    if (to < 1) throw new ApiError(400, `place ${to}: want 1 or more`)
    const [m] = ms.splice(i, 1)
    ms.splice(Math.min(to, ms.length + 1) - 1, 0, m)
    ops.queue = [...ms, ...ops.queue.filter((q) => q.kind !== 'mission')]
    return ms
  }
  return {
    async missionMove(mission, to) {
      return place(mission, typeof to === 'number' ? to : Math.max(1, at(mission) + 1 + (to === 'up' ? -1 : 1)))
    },
    async missionNext(mission) { return place(mission, 1) },
    // Both slots are taken in the fixtures: now goes past the limit, the queue ends at 19:15.
    async queuePreview(project, { when, at, account = 'work' }) {
      const on = (clock: string) => {
        const d = new Date(`2026-11-09T${clock}:00+01:00`)
        while (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1)
        return d.toISOString()
      }
      if (when === 'now') return { project, account, expected_start: now.toISOString(), reason: `past a limit: ${account} has 2 of 2 run slots busy` }
      if (when === 'next') return { project, account, expected_start: on('19:15'), reason: 'after Export reports as CSV (~19:15)' }
      const clock = when === 'daily' ? at || '09:00' : '23:00'
      return { project, account, expected_start: on(clock), reason: clock }
    },
    async queueAdd(project, ref, title, w) {
      const key = `sched-${ref}`
      if (ops.queue.some((x) => x.id === key)) throw new ApiError(409, `${ref} of ${project}: already queued (${key})`)
      const p = await this.queuePreview(project, w)
      ops.queue = [...ops.queue, { kind: 'launch', id: key, project, title, launch_kind: 'run', account: p.account, expected_start: p.expected_start, reason: p.reason }]
      return { id: key, title, when: w.when }
    },
    async queueCancel(entry) {
      if (!ops.queue.some((x) => x.id === entry)) throw new ApiError(404, `no queue entry "${entry}"`)
      ops.queue = ops.queue.filter((x) => x.id !== entry)
    },
    async queueRetry(entry) {
      const q = ops.queue.find((x) => x.id === entry)
      if (!q) throw new ApiError(404, `no queue entry "${entry}"`)
      if (!q.failed) throw new ApiError(409, 'it did not fail: it is still queued')
      ops.queue = ops.queue.map((x) => (x === q ? { ...q, failed: undefined, reason: 'starts on the next tick' } : x))
      return { ok: true, action: 'queue_retry', target: entry, message: 'queued again' }
    },
    async queueDismiss(entry) {
      ops.queue = ops.queue.filter((x) => x.id !== entry)
      return { ok: true, action: 'queue_dismiss', target: entry, message: 'removed from the queue' }
    },
    async missionStart(mission) {
      at(mission)
      ops.queue = ops.queue.filter((q) => q.id !== mission)
      busy(1)
      return { id: mission, state: 'running' }
    },
  }
}

// Ops fixture (item_190): one day. A week answer repeats its lanes on each past day of the week.
function fixtureOps(query: string, queue: OpsQueued[]): Ops {
  const day = { ...(stateOps as unknown as Ops), queue }
  const week = /^week=(.+)$/.exec(query)?.[1]
  if (week) {
    const days = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']
    return { week, days, lanes: day.lanes, queue: day.queue, totals: day.totals }
  }
  const d = /^day=(.+)$/.exec(query)?.[1] ?? day.day ?? ''
  return d === day.day ? day : { day: d ?? '', days: [d ?? ''], lanes: [], queue: day.queue, totals: [] }
}

function fixtureRun(id: string) {
  const l = (stateOps as unknown as Ops).lanes.find((x) => x.keys.includes(id))
  if (!l) return undefined
  return {
    run: id, source: 'dispatch', project: l.project, label: l.title, account: l.account, status: l.state,
    started: l.spans[0]?.start ?? null, ended: l.spans.at(-1)?.end ?? null, cost_usd: l.cost_usd, commits: [],
    branch: l.title, worktree: `/work/${l.project}.wt/${l.title}`, item: null, mission: null,
    report: `## ${l.title}\n\nFixture report: what the run did and what is left.`,
    ...(l.end ? { end: l.end } : {}),
    ...(isLive(l) ? {} : { spend: { kind: 'task', budget_usd: 5, runs: 14, avg_usd: 2.31, max_usd: 5.05, cut: 2 } }),
    ...(isLive(l) ? {} : {
      commits: ['4e1a9c2 chg[MD]: ops docs name the lane sheet tabs', '91b0d3e new[MD]: runbook for the ops page'],
      diffstat: { base: '0f3c2a1', files: 2, insertions: 64, deletions: 9, truncated: false, per_file: [
        { path: 'runbooks/ops-page.md', insertions: 58, deletions: 0 }, { path: 'docs/ops.md', insertions: 6, deletions: 9 },
      ] },
    }),
  }
}

// Changes fixture (item_273): the live lanes of the ops fixture have a cwd.
function fixtureChanges(cwd: string): Changes | undefined {
  if (!(stateOps as unknown as Ops).lanes.some((l) => l.cwd === cwd)) return undefined
  const t = (m: number) => new Date(Date.parse('2026-11-12T11:00:00Z') - m * 60e3).toISOString()
  return {
    cwd, branch: shortPath(cwd).split('/').pop() === 'cr-0w' ? 'main' : 'item-90-ops', base: 'main', ahead: 3, behind: 0, uncommitted: 2,
    diffstat: { base: '0f3c2a1', files: 5, insertions: 233, deletions: 38, truncated: false, per_file: [
      { path: 'tools/nest/src/screens/Ops.tsx', insertions: 142, deletions: 0 },
      { path: 'tools/nest/src/theme.css', insertions: 61, deletions: 12 },
      { path: 'tools/crow-core/internal/api/changes.go', insertions: 18, deletions: 4 },
      { path: 'tools/nest/src/data/ops.ts', insertions: 9, deletions: 2 },
      { path: 'logics/backlog/item_90_ops_page.md', insertions: 3, deletions: 20 },
    ] },
    commits: [
      { sha: 'a41c9e0', subject: 'new[TS/CSS]: lane sheet tabs', time: t(12) },
      { sha: '7d02b5f', subject: 'chg[GO]: core serves lane changes', time: t(48) },
      { sha: 'c9e13aa', subject: 'chg[MD]: ops page item scope', time: t(95) },
    ],
    more: false,
  }
}

// Names the fixture Nest can build: the engine ones plus the compiled-in bricks (item_284).
export const FIXTURE_KNOWN: NestKnown = {
  themes: [...nestThemes],
  heroes: ['holotable', 'none', ...Object.keys(brickHeroes)],
  pages: ['home', 'projects', 'desk', 'ops', 'inbox', 'mrs', 'agenda', 'reports', 'usage', ...brickPages.map((p) => p.key)],
}

type NestYaml = Record<'theme' | 'hero' | 'pages', unknown>

// In-memory crow.yaml modules.nest with the checks of crow-modules set nest (an unknown name
// answers 400 and writes nothing). A hero or pages save starts a build that passes on the second poll.
// The demo crow.yaml carries the theme the device shows, so Settings marks it ON.
function keptTheme(): string | null {
  try { return globalThis.localStorage?.getItem('nest.theme') ?? null } catch { return null }
}

export function fixtureSettings(now: Date, known: NestKnown = FIXTURE_KNOWN, conf: Partial<NestYaml> = {}): SettingsApi {
  const yaml: NestYaml = { theme: conf.theme ?? null, hero: conf.hero ?? null, pages: conf.pages ?? null }
  let served = 1
  let polls = 0
  let build: NestBuild = { state: 'idle', elapsed_s: 0, queued: false, log: [], served: `fixture-${served}` }
  const get = (): NestSettings => ({ file: '/fixture/crow.yaml', ...structuredClone(yaml), known, errors: [] })
  const check = (k: string, v: string, list: string[]) => {
    if (!list.includes(v)) throw new ApiError(400, `crow-modules: unknown ${k} "${v}" (known: ${list.join(', ')})`)
  }
  return {
    get: async () => get(),
    async build() {
      if (build.state === 'building' && ++polls >= 2) {
        served++
        build = { ...build, state: 'ok', elapsed_s: 38, log: ['nest build: ok'], served: `fixture-${served}` }
      } else if (build.state === 'building') build = { ...build, elapsed_s: build.elapsed_s + 12 }
      return { ...build }
    },
    async save(body: NestSave): Promise<NestSaved> {
      if (body.theme !== undefined) check('theme', body.theme, known.themes)
      if (body.hero !== undefined) check('hero', body.hero, known.heroes)
      for (const p of body.pages ?? []) check('page', p, known.pages)
      const changed: string[] = []
      for (const k of ['theme', 'hero', 'pages'] as const) {
        const v = body[k]
        if (v === undefined || JSON.stringify(v) === JSON.stringify(yaml[k])) continue
        yaml[k] = v
        changed.push(k)
      }
      const needs = changed.includes('hero') || changed.includes('pages')
      if (needs) {
        polls = 0
        build = { state: 'building', started_at: now.toISOString(), elapsed_s: 0, queued: false, log: [], served: `fixture-${served}` }
      }
      return { ...get(), changed, needs_build: needs, build: { ...build } }
    },
  }
}

// item_416: the supervisor's status feed. Two fixes in its log, no usage limit.
function fixtureSupervisorStatus(now: Date): SupervisorFeed {
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString()
  return {
    state: 'supervising', children: 1, asks: 0,
    fixes: [
      { at: ago(12), child: 'run-1', project: 'cr-0w', cause: 'stalled 20 min', action: 'nudged the run' },
      { at: ago(55), child: 'h-20261209-151300-a1b2', project: 'cr-0w', cause: 'rebase conflict', action: 'asked the child to rebase on main' },
    ],
  }
}
