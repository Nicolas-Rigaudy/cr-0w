import { apiBrief } from './brief'
import { gateAnswerOf, type CoreAsk } from './askAnswer'
import { apiButler } from './butler'
import { apiSupervisor, apiSupervisorStatus } from './frontDesk'
import { conversationPath, pageQuery, type ConversationPage } from './conversation'
import type { Actions, CancelReply, ItemPrompt, LiveReply, MailThread, RescuePreview, Screen, StartPreview } from './live'
import type { Modules } from './modules'
import type { Review, ReviewAction, ReviewCommit } from './review'
import type { Changes, Ops, RunReport } from './ops'
import type { NestBuild, NestSaved, NestSettings, SettingsApi } from './settings'
import type { DataSource } from './source'
import { listen, type StreamHandlers } from './stream'
import { usageBody, type UsageData } from './usage'
import type { AgendaEvent, GateQuestion, InboxItem, Mission, SectionBody, SectionName, TodayEvent } from './types'

// Live adapter over the core read API (item_144). Same origin, no CORS. Records in
// `data` already follow the core contract types, so the mapping is a type cast.

interface Section<T> {
  section: string
  version: string
  updated_at: string | null
  stale?: boolean
  error?: string
  data: T
}

interface MissionDetail {
  mission: Mission
  versions?: Array<{ version: number; questions?: GateQuestion[] | null }>
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>

// GET /api/doc/<row id>[?path=<artifact>] (item_354).
export function docUrl(base: string, item: string, path?: string) {
  return `${base}/doc/${item.split('/').map(encodeURIComponent).join('/')}${path ? `?path=${encodeURIComponent(path)}` : ''}`
}

async function failure(res: Response): Promise<ApiError> {
  let msg = res.statusText
  // Guard and lookup errors carry {error}; refused live actions carry their event {message}.
  try {
    const b = (await res.json()) as { error?: string; message?: string }
    msg = b.error ?? b.message ?? msg
  } catch { /* body not JSON */ }
  return new ApiError(res.status, msg)
}

// A body read as text that keeps the last parsed value while the text is the same (item_249):
// a 200 with an unchanged body returns the same reference, as a 304 does.
function sameText<T>(parse: (raw: string) => T) {
  let raw: string | null = null
  let last: T
  return (text: string): T => {
    if (text !== raw) { last = parse(text); raw = text }
    return last
  }
}

// A cached GET remembers its ETag and last value. A 304 or an unchanged body returns the same
// reference, so callers can skip work when nothing changed.
function cached<T>(get: Fetch, url: string, read: (body: Section<unknown>) => T, empty: T) {
  let etag = ''
  let last = empty
  let pending: Promise<T> | null = null
  const parse = sameText((t) => read(JSON.parse(t) as Section<unknown>))
  const load = async (): Promise<T> => {
    const res = await get(url, { headers: etag ? { 'If-None-Match': etag } : {}, cache: 'no-store' })
    if (res.status === 304) return last
    if (!res.ok) throw await failure(res)
    const text = await res.text()
    etag = res.headers.get('ETag') ?? ''
    last = parse(text)
    return last
  }
  // Concurrent readers share one request.
  return (): Promise<T> => (pending ??= load().finally(() => { pending = null }))
}

const records = <T>(get: Fetch, url: string) => cached<T[]>(get, url, (b) => (b.data as T[] | null) ?? [], [])

const EMPTY: SectionBody = { data: null, stale: true, error: 'not loaded yet', updated_at: null }

const scriptSection = (get: Fetch, url: string) =>
  cached<SectionBody>(get, url, (b) => ({ data: b.data, stale: b.stale ?? false, error: b.error, updated_at: b.updated_at }), EMPTY)

// Timed events of crow-today; all-day markers (office, leave) are not slots.
export function agendaOf(today: SectionBody): AgendaEvent[] {
  const events = (today.data as { events?: TodayEvent[] } | null)?.events ?? []
  return events
    .filter((e) => !e.all_day)
    .map((e) => ({ id: `${e.start} ${e.subject}`, title: e.subject, start: e.start, end: e.end }))
}

// Live actions: same-origin POSTs with the CSRF header core requires (adr_001).
export function apiActions(base = '/api', get: Fetch = (i, init) => fetch(i, init)): Actions {
  const post = async <T = LiveReply>(path: string, body?: unknown, method = 'POST'): Promise<T> => {
    const res = await get(`${base}${path}`, {
      method,
      headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
    if (!res.ok) throw await failure(res)
    return (await res.json()) as T
  }
  const id = encodeURIComponent
  return {
    send: (pid, text) => post(`/sessions/${pid}/send`, { text }),
    interrupt: (pid) => post(`/sessions/${pid}/interrupt`),
    answer: (pid, prompt, option, confirm) => post(`/sessions/${pid}/answer`, { prompt, option, confirm }),
    ask: (pid, prompt, answers) => post(`/sessions/${pid}/answer`, { prompt, answers }),
    stop: (pid) => post(`/sessions/${pid}/stop`),
    attach: (pid) => post(`/sessions/${pid}/attach`),
    screen: async (pid) => {
      const res = await get(`${base}/sessions/${pid}/screen`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as Screen
    },
    keys: (pid, keys) => post<unknown>(`/sessions/${pid}/keys`, { keys }),
    resize: (pid, cols, rows) => post<unknown>(`/sessions/${pid}/resize`, { cols, rows }),
    async rescuePreview(account) {
      const res = await get(`${base}/rescue/${id(account)}`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as RescuePreview
    },
    rescue: (account, to, sessions) => post(`/rescue/${id(account)}`, { to, sessions }),
    resume: (conv, account) => post(`/sessions/${id(conv)}/resume`, account ? { account } : undefined),
    start: (s) => post('/sessions', s),
    itemPrompt: async (project, ref) => {
      const res = await get(`${base}/items/${id(project)}/${id(ref)}/prompt`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as ItemPrompt
    },
    startItem: (project, ref, account) => post(`/items/${id(project)}/${id(ref)}/start`, account ? { account } : undefined),
    pinHealth: (project, health, reason) => post(`/portfolio/${id(project)}/pin`, { health, reason }),
    unpinHealth: (project) => post(`/portfolio/${id(project)}/unpin`),
    dispatch: (r) => post('/dispatch', r),
    stopRun: (run) => post(`/dispatch/${id(run)}/stop`),
    retryRun: (run, account) => post(`/dispatch/${id(run)}/retry`, account ? { account } : undefined),
    continueRun: (run) => post(`/dispatch/${id(run)}/continue`),
    dismissRun: (run) => post(`/dispatch/${id(run)}/dismiss`),
    pushRun: (run) => post(`/dispatch/${id(run)}/push`),
    landRun: (run) => post(`/dispatch/${id(run)}/land`),
    mail: (mail, verb) => post(`/today/${id(mail)}/${verb}`),
    mailThread: async (mail) => {
      const res = await get(`${base}/today/${id(mail)}/thread`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as MailThread
    },
    mailDraft: (mail, text, all) => post(`/today/${id(mail)}/draft`, { text, all }),
    missionAnswer: (mission, item, verb, text, version, words) =>
      post<unknown>(`/missions/${id(mission)}/answer`, { item, verb, ...(text.trim() ? { text } : {}), ...(words?.length ? { words } : {}), version }),
    missionStop: (mission) => post<unknown>(`/missions/${id(mission)}/stop`),
    missionContinue: (mission) => post<unknown>(`/missions/${id(mission)}/continue`),
    missionNote: (mission, text) => post<unknown>(`/missions/${id(mission)}/note`, { text }),
    missionReply: (mission, text, version) => post<unknown>(`/missions/${id(mission)}/reply`, { text, version }),
    missionCancel: (mission, reason) => post<CancelReply>(`/missions/${id(mission)}/cancel`, reason ? { reason } : undefined),
    missionMove: (mission, to) => post<unknown>(`/missions/${id(mission)}/move`, typeof to === 'number' ? { to } : { dir: to }),
    missionNext: (mission) => post<unknown>(`/missions/${id(mission)}/next`),
    missionStart: (mission) => post<unknown>(`/missions/${id(mission)}/start`),
    // Row ids hold slashes (<mission>/v<N>/<question>): each part is escaped, the slashes stay.
    inboxHide: (item, question) => post<unknown>(`/inbox/${item.split('/').map(id).join('/')}/hide`, question ? { question } : undefined),
    decisionAnswer: (d, option, note, question) => post<unknown>(`/decisions/${id(d)}/answer`, { option, ...(note && { note }), ...(question && { question }) }),
    approvalAnswer: (a, verb, hash, note) => post<unknown>(`/approvals/${id(a)}/answer`, { verb, hash, ...(note && { note }) }),
    askAnswer: (ask, a) => post<unknown>(`/asks/${id(ask)}/answer`, typeof a === 'string' ? { text: a } : { cards: a }),
    routine: (unit, verb, account) => post(`/routines/${id(unit)}/${verb}`, account ? { account } : undefined),
    afkRead: async (job) => {
      const res = await get(`${base}/afk?id=${id(job)}`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as { id: string; text: string }
    },
    afkSave: (job, text) => post('/afk', { id: job, text }, 'PUT'),
    queuePreview: async (project, w) => {
      const q = new URLSearchParams({ project, when: w.when, ...(w.at && { at: w.at }), ...(w.account && { account: w.account }) })
      const res = await get(`${base}/queue/preview?${q}`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as StartPreview
    },
    queueAdd: (project, ref, title, w) => post('/queue', { project, ref, title, ...w }),
    queueCancel: (entry) => post<unknown>(`/queue?id=${id(entry)}`, undefined, 'DELETE'),
    queueRetry: async (entry) => {
      await post<unknown>(`/queue/retry?id=${id(entry)}`)
      return { ok: true, action: 'queue_retry', target: entry, message: 'queued again' }
    },
    queueDismiss: async (entry) => {
      const e = await post<{ when?: string }>(`/queue/dismiss?id=${id(entry)}`)
      return { ok: true, action: 'queue_dismiss', target: entry, message: e.when === 'daily' ? 'dismissed, starts again on its next day' : 'removed from the queue' }
    },
    afkSkip: (job) => post(`/afk/skip?id=${id(job)}`),
    module: (brick, action, item) => post(`/modules/${id(brick)}/actions/${id(action)}`, item === undefined ? undefined : { item }),
    review: async (ref) => {
      const res = await get(`${base}/reviews?repo=${id(ref.repo)}&number=${ref.number}`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as Review
    },
    reviewStart: (s) => post('/reviews/start', s),
    reviewDecide: (ref, finding, decision, note) => post('/reviews/decide', { ...ref, finding, decision, ...(note?.trim() ? { note } : {}) }),
    reviewApply: (ref) => post('/reviews/apply', ref),
    reviewActions: (ref) => post<ReviewAction[]>('/reviews/actions', ref),
    reviewAct: (ref, action, hash) => post('/reviews/act', { ...ref, id: action, hash }),
    reviewCommit: (ref) => post<ReviewCommit>('/reviews/commit', ref),
  }
}

// Nest settings (item_284): reads are plain GETs, the save carries the CSRF header.
export function apiSettings(base = '/api', get: Fetch = (i, init) => fetch(i, init)): SettingsApi {
  const read = async <T>(path: string): Promise<T> => {
    const res = await get(`${base}${path}`, { cache: 'no-store' })
    if (!res.ok) throw await failure(res)
    return (await res.json()) as T
  }
  return {
    get: () => read<NestSettings>('/settings/nest'),
    build: () => read<NestBuild>('/settings/nest/build'),
    async save(body) {
      const res = await get(`${base}/settings/nest`, {
        method: 'POST',
        headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as NestSaved
    },
  }
}

export function apiSource(base = '/api', get: Fetch = (i, init) => fetch(i, init)): DataSource {
  const missions = records<Mission>(get, `${base}/state/missions`)
  // all=1 keeps answered asks, which mission detail lists as history.
  const inbox = records<InboxItem>(get, `${base}/state/inbox?all=1`)
  const sections = new Map<SectionName, () => Promise<SectionBody>>()
  const section = (name: SectionName | string) => {
    let read = sections.get(name as SectionName)
    if (!read) sections.set(name as SectionName, (read = scriptSection(get, `${base}/state/${encodeURIComponent(name)}`)))
    return read()
  }
  // /api/modules answers 304 while no switch or manifest changed: the same object comes back.
  let mods: Modules | null = null
  let modsTag = ''
  const modsParse = sameText((t) => JSON.parse(t) as Modules)
  const modules = async (): Promise<Modules> => {
    const res = await get(`${base}/modules`, { headers: modsTag ? { 'If-None-Match': modsTag } : {}, cache: 'no-store' })
    if (res.status === 304 && mods) return mods
    if (!res.ok) throw await failure(res)
    mods = modsParse(await res.text())
    modsTag = res.headers.get('ETag') ?? ''
    return mods
  }
  // GET /api/usage (item_227): a 304 returns the same object.
  let usage: UsageData | null = null
  let usageTag = ''
  const usageParse = sameText((t) => usageBody(JSON.parse(t)))
  const usageRead = async (): Promise<UsageData> => {
    const res = await get(`${base}/usage`, { headers: usageTag ? { 'If-None-Match': usageTag } : {}, cache: 'no-store' })
    if (res.status === 304 && usage) return usage
    if (!res.ok) throw await failure(res)
    usage = usageParse(await res.text())
    usageTag = res.headers.get('ETag') ?? ''
    return usage
  }
  // The agenda array is rebuilt only when the today body changes.
  let today: SectionBody | null = null
  let agenda: AgendaEvent[] = []
  return {
    missions,
    inbox,
    section,
    modules,
    brickSection: section,
    usage: usageRead,
    async mission(id) {
      const res = await get(`${base}/missions/${encodeURIComponent(id)}`, { cache: 'no-store' })
      if (res.status === 404) return undefined
      if (!res.ok) throw await failure(res)
      return ((await res.json()) as MissionDetail).mission
    },
    async questions(id, version) {
      const res = await get(`${base}/missions/${encodeURIComponent(id)}`, { cache: 'no-store' })
      if (!res.ok) return []
      const d = (await res.json()) as MissionDetail
      return d.versions?.find((v) => v.version === version)?.questions ?? []
    },
    async askQuestion(ask) {
      const res = await get(`${base}/asks/${encodeURIComponent(ask)}`, { cache: 'no-store' })
      if (!res.ok) return undefined
      const v = (await res.json()) as { question?: GateQuestion; ask?: CoreAsk }
      // Every choice offers "none of these" (item_469), asks posted before the standard too.
      return v.question && { ...v.question, multi: !!v.ask?.multi, other: !!v.ask?.other || !!v.question.choices?.length,
        answer: gateAnswerOf(v.ask), state: v.ask?.state, title: v.ask?.title, summary: v.ask?.summary }
    },
    async decisionQuestion(d) {
      const res = await get(`${base}/decisions/${encodeURIComponent(d)}`, { cache: 'no-store' })
      if (!res.ok) return undefined
      const v = (await res.json()) as { question?: GateQuestion; decision?: { context?: string; recommend?: string } }
      return v.question && { ...v.question, title: v.question.text, summary: v.decision?.context, recommend: v.decision?.recommend }
    },
    artifact: (id, path) => `${base}/missions/${encodeURIComponent(id)}/artifacts/${path.split('/').map(encodeURIComponent).join('/')}`,
    docUrl: (item, path) => docUrl(base, item, path),
    imageUrl: (path) => `${base}/image?path=${encodeURIComponent(path)}`,
    async docText(item, path) {
      const res = await get(docUrl(base, item, path), { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return res.text()
    },
    async conversation(target, page) {
      const res = await get(`${base}${conversationPath(target)}${pageQuery(page)}`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as ConversationPage
    },
    async ops(query) {
      const res = await get(`${base}/state/ops?${query}`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return ((await res.json()) as Section<Ops>).data
    },
    async run(id) {
      const res = await get(`${base}/runs/${encodeURIComponent(id)}`, { cache: 'no-store' })
      if (res.status === 404) return undefined
      if (!res.ok) throw await failure(res)
      return (await res.json()) as RunReport
    },
    async changes(cwd) {
      const res = await get(`${base}/changes?cwd=${encodeURIComponent(cwd)}`, { cache: 'no-store' })
      if (res.status === 404 || res.status === 400) return undefined
      if (!res.ok) throw await failure(res)
      return (await res.json()) as Changes
    },
    // The agenda follows the today section; a failure (mail off, script error) keeps the
    // last one, so only missions and inbox decide that core is down.
    async agenda() {
      let body: SectionBody
      try {
        body = await section('today')
      } catch {
        return agenda
      }
      if (body !== today) [today, agenda] = [body, agendaOf(body)]
      return agenda
    },
    actions: apiActions(base, get),
    now: () => new Date(),
    butler: apiButler(base, get),
    supervisor: apiSupervisor(base, get),
    supervisorStatus: apiSupervisorStatus(base, get),
    brief: apiBrief(base, get),
    settings: apiSettings(base, get),
    poll: 5000,
    ...(typeof EventSource !== 'undefined' && { stream: (on: StreamHandlers) => listen(`${base}/stream`, on) }),
  }
}
