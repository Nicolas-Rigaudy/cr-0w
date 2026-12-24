import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Reply } from '../ui/Reply'
import { cutsOf, dispatchOf, type Cut } from '../data/live'
import { fmt } from '../format'
import {
  axis, cleanOps, clock, endText, groups, hours, isLive, isoWeek, oneline, parisDay, parisHour, runId, shiftDay, shortPath, spendText, stats, usd,
  type Changes, type DiffStat, type Ops as OpsData, type Scale, type OpsLane, type OpsQueued, type RunReport,
} from '../data/ops'
import { useAction, type ActionSpec } from '../data/useAction'
import { useSource, type Snapshot } from '../data/useData'
import { RunSignals, signalTag } from '../ui/RunSignals'
import { Link, navigate, useKeepQuery, useQuery } from '../router'
import { Sheet, type Confirm } from '../ui/Sheet'
import { LAPTOP, useMedia } from '../ui/useMedia'
import { useTheme } from '../ui/theme'
import { OpsG } from './OpsGundam'
import { cutId, CutRows, rescueConfirm } from './rescue'

// Ops (item_190): everything the owner or crow worked on, by day or by week, what waits
// to run, and the totals. Reads GET /api/state/ops; a lane opens its run report.

type Mode = 'day' | 'week'
type By = 'project' | 'kind'

const GLYPH: Record<OpsLane['kind'], string> = { interactive: '◉', run: '▷', mission: '▷', routine: '▷' }
const LEGEND = [['working', 'working'], ['waiting', 'waits on you'], ['idle', 'idle'], ['stuck', 'stuck'], ['failed', 'failed'], ['done', 'done']] as const
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' })
const LONG = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
export const dayLabel = (d: string) => fmt(LONG, `${d}T12:00:00Z`)

// Position of an hour on the [lo, hi] axis, in percent.
export const pct = (h: number, [lo, hi]: [number, number]) => `${(Math.max(lo, Math.min(hi, h)) - lo) / (hi - lo) * 100}%`

const dur = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` }
const WHEN = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Europe/Paris' })
export const when = (t: string, now: Date) => `${parisDay(new Date(t)) === parisDay(now) ? 'today' : fmt(WHEN, t)} ${clock(t)}`

export function age(from: string, now: Date) {
  const m = Math.max(0, Math.round((now.getTime() - Date.parse(from)) / 60000))
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
}

// Data, navigation and queue confirms of the Ops page, shared by the cyber and gundam views.
type OpsView = { query: string; mode: Mode; day: string; data: OpsData }
const OPS_SEEN = new Map<string, OpsView>()
/** Seeds the last-seen cache, so a static render draws Ops with its data loaded (tests). */
export const seedOps = (v: OpsView) => { OPS_SEEN.set(v.query, v) }

export function useOps(snap: Snapshot, refresh?: () => Promise<void>) {
  const src = useSource()
  const now = snap.now
  const today = parisDay(now)
  const q = useQuery()
  const project = q.get('project') ?? undefined
  // ?run=<id> (Desk "Open mission"): open the lane of that run once it loads.
  const wantRun = q.get('run')
  const [mode, setMode] = useState<Mode>(q.get('mode') === 'week' ? 'week' : 'day')
  const [day, setDay] = useState(/^\d{4}-\d{2}-\d{2}$/.test(q.get('day') ?? '') ? q.get('day')! : today)
  const [by, setBy] = useState<By>(q.get('by') === 'kind' ? 'kind' : 'project')
  useKeepQuery({ mode: mode === 'week' ? mode : null, day: day === today ? null : day, by: by === 'kind' ? by : null })
  // The last payload per query paints at once on a return to Ops, before the reload (item_464).
  const [view, setView] = useState<OpsView | null>(() => OPS_SEEN.get(mode === 'day' ? `day=${day}` : `week=${isoWeek(day)}`) ?? null)
  const data = view?.data ?? null
  const [error, setError] = useState('')
  const [open, setOpen] = useState<OpsLane | null>(null)
  const [sheet, setSheet] = useState<Confirm | null>(null)
  const query = mode === 'day' ? `day=${day}` : `week=${isoWeek(day)}`

  const want = useRef(query)
  want.current = query
  const load = useCallback(async () => {
    try {
      const d = cleanOps(await src.ops(query))
      if (want.current !== query) return
      const v = { query, mode, day, data: d }
      OPS_SEEN.set(query, v)
      setView(v)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [src, query, mode, day])
  useEffect(() => {
    void load()
    if (!src.poll || !(mode === 'week' ? isoWeek(today) === isoWeek(day) : day === today)) return
    const t = setInterval(() => { if (!document.hidden) void load() }, Math.max(src.poll, 30_000))
    return () => clearInterval(t)
  }, [load, src.poll, mode, day, today])

  const lanes = useMemo(() => (data?.lanes ?? []).filter((l) => !project || l.project === project), [data, project])
  const opened = useRef('')
  useEffect(() => {
    if (!wantRun || opened.current === wantRun) return
    const hit = lanes.find((l) => l.id === wantRun || l.keys.some((k) => k.startsWith(wantRun) || wantRun.startsWith(k)))
    if (hit) { opened.current = wantRun; setOpen(hit) }
  }, [lanes, wantRun])
  const totals = useMemo(() => (data?.totals ?? []).filter((t) => t.by === by && (!project || by === 'kind' || t.name === project)), [data, by, project])
  const dispatch = dispatchOf(snap.sections.dispatch)
  const s = stats(lanes.filter((l) => mode === 'week' || l.day === day))
  const reload = async () => { await load(); await refresh?.() }
  // Queue and lane actions answer at the click (item_377): the row changes or its button reads
  // pending, the call runs behind, a refusal shows in a status line where the action came from.
  const ua = useAction<OpsQueued[]>(data?.queue ?? NONE, reload)
  const queue = ua.view
  const [said, setSaid] = useState<OpsSaid | null>(null)
  const [doing, setDoing] = useState<Record<string, string>>({})
  const act: OpsAct = (id, at, busy, say, call, spec) => {
    if (ua.pending(id)) return
    setSaid({ text: say, at })
    setDoing((d) => ({ ...d, [id]: busy }))
    void ua.run(id, call, spec).then((ok) => {
      setDoing(({ [id]: _, ...d }) => d)
      setSaid((s) => (!ok ? { text: ua.error(id), f: true, at } : s?.text === say ? null : s))
    })
  }
  const busyAs = (id: string) => (ua.pending(id) ? doing[id] ?? 'Working…' : '')
  const step = mode === 'day' ? 1 : 7
  const label = mode === 'day' ? (day === today ? `Today · ${dayLabel(day)}` : dayLabel(day)) : `Week ${isoWeek(day).slice(6)} · ${dayLabel(data?.days[0] ?? day)}`

  const gone = (q: OpsQueued) => ({ patch: (v: OpsQueued[]) => v.filter((x) => !same(x, q)), until: (v: OpsQueued[]) => !v.some((x) => same(x, q)) })
  const cancel = (q: OpsQueued) => setSheet({
    title: 'Cancel this mission?',
    lead: 'It leaves the queue and never runs.',
    target: [['Mission', q.id], ['Project', q.project ?? '']],
    note: 'crow mission cancel',
    ok: 'Cancel mission',
    danger: true,
    run: async () => act(qid(q), 'queue', 'Cancelling…', `Cancelling ${q.title}…`, () => src.actions.missionCancel(q.id), gone(q)),
  })

  const [edit, setEdit] = useState<OpsQueued | null>(null)
  const routine = (q: OpsQueued, verb: 'run' | 'pause' | 'resume') => setSheet({
    title: verb === 'run' ? `Run ${q.title} now?` : verb === 'pause' ? `Pause ${q.title}?` : `Resume ${q.title}?`,
    lead: verb === 'run' ? 'It starts once now. The timer keeps its schedule.'
      : verb === 'pause' ? 'The timer stops and stays off until you resume it.' : 'The timer starts again on its schedule.',
    target: [['Routine', q.id], ...(q.next ? [['Next', when(q.next, now)] as [string, string]] : [])],
    note: `crow-routine ${verb} ${q.id}`,
    ok: verb === 'run' ? 'Run now' : verb === 'pause' ? 'Pause' : 'Resume',
    ...(verb === 'run' ? { pick: {} } : {}),
    run: async (account?: string) => {
      const paused = verb === 'pause'
      act(qid(q), 'queue', ROUTINE_BUSY[verb], `${ROUTINE_BUSY[verb].slice(0, -1)} ${q.title}…`, async () => {
        const r = await src.actions.routine(q.id, verb, account)
        if (r.ok && verb === 'run') setSaid({ text: r.message, at: 'queue' })
        return r
      },
        verb === 'run' ? undefined : {
          patch: (v) => v.map((x) => (same(x, q) ? { ...x, paused } : x)),
          until: (v) => v.find((x) => same(x, q))?.paused === paused,
        })
    },
  })
  const skip = (q: OpsQueued) => setSheet({
    title: 'Drop this AFK job?',
    lead: 'The job file moves to afk/superseded and its queue row is marked skipped.',
    target: [['Job', q.id], ...(q.project ? [['Project', q.project] as [string, string]] : [])],
    note: 'local/state/afk',
    ok: 'Drop job',
    danger: true,
    run: async () => act(qid(q), 'queue', 'Dropping…', `Dropping ${q.title}…`, () => src.actions.afkSkip(q.id), gone(q)),
  })

  // Rescue (item_366): core names the sessions and the target first, the sheet shows them, then they move.
  const cuts = useMemo(() => cutsOf(snap.sections.sessions, snap.sections.dispatch, now), [snap.sections.sessions, snap.sections.dispatch, now])
  const rescue = (c: Cut) => act(cutId(c), 'queue', 'Checking…', `Checking the sessions of ${c.account}…`, async () => {
    const p = await src.actions.rescuePreview(c.account)
    if (!p.sessions.length) { setSaid({ text: `Nothing to move on ${c.account}.`, at: 'queue' }); return }
    setSheet(rescueConfirm(p, (to) => act(cutId(c), 'queue', 'Moving…', `Moving ${c.account} to ${to}…`, async () => {
      const r = await src.actions.rescue(c.account, to, p.sessions.map((s) => s.id))
      if (r.ok) setSaid({ text: r.message, at: 'queue' })
      return r
    })))
  })

  const [scale, setScale] = useState<Scale>('work')
  return {
    src, now, today, project, mode, setMode, day, setDay, by, setBy, view, data, error, open, setOpen, sheet, setSheet,
    query, load, reload, lanes, totals, dispatch, s, queue, step, label, cancel, edit, setEdit, routine, skip, scale, setScale,
    act, busyAs, said, cuts, rescue,
  }
}

const NONE: OpsQueued[] = []
export type OpsSaid = { text: string; f?: boolean; at: 'queue' | 'lane' }
export type OpsAct = (id: string, at: OpsSaid['at'], busy: string, say: string, call: () => Promise<unknown>, spec?: ActionSpec<OpsQueued[]>) => void
const ROUTINE_BUSY = { run: 'Starting…', pause: 'Pausing…', resume: 'Resuming…' } as const
const same = (a: OpsQueued, b: OpsQueued) => a.kind === b.kind && a.id === b.id
// One pending id per queue row: a row takes one action at a time.
export const qid = (q: OpsQueued) => `${q.kind}:${q.id}`
export function Said({ said, at }: { said: OpsSaid | null; at: OpsSaid['at'] }) {
  return said?.at === at ? <div className={`ops-said${said.f ? ' c-f' : ' sub'}`} role="status">{said.text}</div> : null
}

// Missions in their new order, other rows where they were (the click patch of a move).
export function moveMission(v: OpsQueued[], id: string, to: number | 'up' | 'down'): OpsQueued[] {
  const ms = v.filter((q) => q.kind === 'mission')
  const i = ms.findIndex((m) => m.id === id)
  const j = to === 'up' ? i - 1 : to === 'down' ? i + 1 : to - 1
  if (i < 0 || j < 0 || j >= ms.length || j === i) return v
  const r = [...ms]
  r.splice(j, 0, ...r.splice(i, 1))
  let k = 0
  return v.map((q) => (q.kind === 'mission' ? r[k++] : q))
}

export function Ops(p: { snap: Snapshot; refresh?: () => Promise<void> }) {
  return useTheme() === 'gundam' ? <OpsG {...p} /> : <OpsCyber {...p} />
}

function OpsCyber({ snap, refresh }: { snap: Snapshot; refresh?: () => Promise<void> }) {
  const {
    src, now, today, project, mode, setMode, day, setDay, by, setBy, view, data, error, open, setOpen, sheet, setSheet,
    query, lanes, totals, dispatch, s, queue, step, label, cancel, edit, setEdit, routine, skip, scale, setScale, act, busyAs, said, cuts, rescue,
  } = useOps(snap, refresh)
  const kinds = (k: OpsQueued['kind']) => queue.filter((q) => q.kind === k).length
  const qsum = ([['mission', 'missions'], ['routine', 'routines'], ['afk', 'afk']] as const)
    .filter(([k]) => kinds(k)).map(([k, t]) => `${kinds(k)} ${kinds(k) === 1 && k !== 'afk' ? k : t}`).join(' · ')
  const scope = lanes.filter((l) => mode === 'week' || l.day === day)
  const sess = scope.filter((l) => l.kind === 'interactive'), runs = scope.filter((l) => l.kind !== 'interactive')
  const sum = (ls: OpsLane[], f: (l: OpsLane) => number) => ls.reduce((x, l) => x + f(l), 0)
  const maxA = Math.max(1, ...totals.map((t) => t.active_s))
  // Phone and tablet (item_274, phone/compare.html option B): Now card, queue, timeline, totals.
  const laptop = useMedia(LAPTOP)
  const [row, setRow] = useState<string | null>(null)
  const current = mode === 'day' ? day === today : isoWeek(day) === isoWeek(today)
  const scaleSeg = (
    <span className={`seg${laptop ? '' : ' sm'}`} role="tablist" aria-label="Time scale">
      {([['work', '08–20'], ['full', '24H']] as const).map(([k, t]) => (
        <button key={k} type="button" role="tab" aria-selected={scale === k} className={scale === k ? 'on' : ''} onClick={() => setScale(k)}>{t}</button>
      ))}
    </span>
  )

  const timeline = (
    <section className="pn ops-tlp" aria-label="Timeline">
      {!laptop && <h2 className="ph"><span>Timeline</span>{scaleSeg}</h2>}
      {error && <div className="err" role="alert">{error}</div>}
      {!data && !error && <div className="sub">Loading…</div>}
      {view && (
        <div key={view.mode} className={`ops-view${view.query !== query ? ' ops-stale' : ''}`}>
          {view.mode === 'day'
            ? <Day lanes={lanes} queue={queue} day={view.day} today={today} now={now} scale={scale} dispatch={dispatch} onOpen={setOpen} />
            : <Week days={view.data.days} lanes={lanes} today={today} now={now} scale={scale} onDay={(d) => { setDay(d); setMode('day') }} />}
        </div>
      )}
      <div className="ops-legend" aria-label="Legend">
        {LEGEND.map(([k, t]) => <span key={k}><i className={`sw st-${k}`} />{t}</span>)}
        <span><i className="sw st-working live" />live</span>
        <span><i className="sw planned" />planned</span>
        <span>x axis: Paris time · ▷ run · ◉ session</span>
      </div>
    </section>
  )

  const queuePanel = (
    <Queue queue={queue} qsum={qsum} now={now} slots={dispatch.slots} src={src} act={act} busyAs={busyAs} said={said}
      onCancel={cancel} onRoutine={routine} onEdit={setEdit} onSkip={skip} cuts={cuts} onRescue={rescue} />
  )

  const totalsHead = (
    <h2 className="ph" id="ot">
      <span>{laptop ? `${mode === 'day' ? dayLabel(day) : `Week ${isoWeek(day).slice(6)}`} totals` : 'Totals'}</span>
      <span className="seg sm" role="tablist" aria-label="Group by">
        {(['project', 'kind'] as const).map((b) => (
          <button key={b} type="button" role="tab" aria-selected={by === b} className={by === b ? 'on' : ''} onClick={() => setBy(b)}>{b.toUpperCase()}</button>
        ))}
      </span>
    </h2>
  )

  // Phone totals: four columns; a tap on a row shows its lanes, wait and stuck.
  const totalsPhone = (
    <section className="pn" aria-labelledby="ot">
      {totalsHead}
      <table className="ops-tot ops-tot4 num">
        <thead><tr><th>{by}</th><th>active</th><th title="failed or stuck">!</th><th>cost</th></tr></thead>
        <tbody>
          {totals.map((t) => {
            const on = row === t.name
            const toggle = () => setRow(on ? null : t.name)
            return (
              <Fragment key={t.name}>
                <tr className={`ops-tr${on ? ' on' : ''}`} tabIndex={0} aria-expanded={on} onClick={toggle}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } }}>
                  <td>{t.name}</td><td>{hours(t.active_s)}h</td>
                  <td className={t.failed ? 'c-f' : t.stuck ? 'c-stuck' : 'ops-zero'}>{t.failed + t.stuck}</td><td>{usd(t.cost_usd)}</td>
                </tr>
                {on && (
                  <tr className="ops-tx"><td colSpan={4}>
                    {t.lanes} {t.lanes === 1 ? 'lane' : 'lanes'} · wait {hours(t.wait_s)}h · <span className={t.stuck ? 'c-stuck' : ''}>{t.stuck} stuck</span> · <span className={t.failed ? 'c-f' : ''}>{t.failed} failed</span>
                  </td></tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {totals.length > 0 && <div className="sub ops-thelp">Tap a row for lanes, wait, stuck.</div>}
    </section>
  )

  return (
    <>
      <div className="ops">
        <div className="ops-head">
          <h1 className="dt">Ops</h1>
          <div className="seg" role="tablist" aria-label="View">
            {(['day', 'week'] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m.toUpperCase()}</button>
            ))}
          </div>
          <div className="ops-nav">
            <button type="button" className="icon-btn" aria-label="Earlier" onClick={() => setDay(shiftDay(day, -step))}>◀</button>
            <span className="num">{label}</span>
            <button type="button" className="icon-btn" aria-label="Later" disabled={shiftDay(day, step) > today && (mode === 'day' || isoWeek(shiftDay(day, step)) > isoWeek(today))}
              onClick={() => setDay(shiftDay(day, step) > today ? today : shiftDay(day, step))}>▶</button>
          </div>
          {laptop && scaleSeg}
          {project && (
            <button type="button" className="chip-f" onClick={() => navigate('/ops')} aria-label={`Clear filter ${project}`}>
              {project.toUpperCase()} <span aria-hidden="true">×</span>
            </button>
          )}
          <span className="ops-stats num">
            {s.lanes} lanes · {dur(s.active_s)} active · {usd(s.cost)} · <span className={s.failed ? 'c-f' : ''}>{s.failed} failed</span>
          </span>
        </div>

        {!laptop && current && data && <Now lanes={lanes} queue={queue} dispatch={dispatch} now={now} onOpen={setOpen} />}
        {!laptop && queuePanel}
        {timeline}
        {!laptop && totalsPhone}

        {laptop && <div className="ops-low">
          {queuePanel}

          <section className="pn" aria-labelledby="ot">
            {totalsHead}
            <table className="ops-tot num">
              <thead><tr><th>{by}</th><th>lanes</th><th>active h</th><th>wait</th><th>stuck</th><th>failed</th><th>cost</th></tr></thead>
              <tbody>
                {totals.map((t) => (
                  <tr key={t.name}>
                    <td><i className="ops-bar" style={{ width: `${Math.max(3, t.active_s / maxA * 80)}px` }} />{t.name}</td><td>{t.lanes}</td><td>{hours(t.active_s)}</td><td>{hours(t.wait_s)}</td>
                    <td className={t.stuck ? 'c-stuck' : ''}>{t.stuck}</td><td className={t.failed ? 'c-f' : ''}>{t.failed}</td><td>{usd(t.cost_usd)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>sessions / runs</td><td>{sess.length} / {runs.length}</td>
                  <td>{hours(sum(sess, (l) => l.active_s))} / {hours(sum(runs, (l) => l.active_s))}</td><td /><td /><td />
                  <td>{usd(sum(sess, (l) => l.cost_usd))} / {usd(sum(runs, (l) => l.cost_usd))}</td>
                </tr>
              </tfoot>
            </table>
          </section>
        </div>}
      </div>
      {open && <LaneSheet lane={open} now={now} pid={agentOf(open, dispatch)?.pid} onClose={() => setOpen(null)} />}
      {sheet && <Sheet c={sheet} onClose={() => setSheet(null)} />}
      {edit && <AfkSheet job={edit} src={src} onClose={() => setEdit(null)} />}
    </>
  )
}

type Src = ReturnType<typeof useSource>
type Drag = { id: string; to: number; y: number; dy: number }
const ORD = ['1st', '2nd', '3rd']
const ordinal = (n: number) => ORD[n - 1] ?? `${n}th`

// The queue (item_190, order item_272): missions start by position when a slot frees.
// Missions reorder with ⠿ drag (long press on touch), ▲ ▼, or RUN ▾ (next in line, start now).
export function Queue({ queue, qsum, now, slots, src, act: run, busyAs, said, onCancel, onRoutine, onEdit, onSkip, cuts = [], onRescue, g = false }: {
  queue: OpsQueued[]; qsum: string; now: Date; slots: { busy: number; max: number }; src: Src
  act: OpsAct; busyAs: (id: string) => string; said: OpsSaid | null
  onCancel: (q: OpsQueued) => void; onRoutine: (q: OpsQueued, verb: 'run' | 'pause' | 'resume') => void
  onEdit: (q: OpsQueued) => void; onSkip: (q: OpsQueued) => void
  cuts?: Cut[]; onRescue?: (c: Cut) => void
  // Gundam (item_304, design-system/ops): Run now and ⋯ per row, a slot gauge, one plate header.
  g?: boolean
}) {
  const [menu, setMenu] = useState<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const rows = useRef(new Map<string, HTMLDivElement>())
  const box = useRef<HTMLDivElement>(null)
  const missions = queue.filter((q) => q.kind === 'mission')
  // A live move or start holds the order: no other reorder until it lands.
  const busy = missions.some((m) => busyAs(qid(m)))
  const over = slots.max > 0 && slots.busy > slots.max
  const full = slots.max > 0 && slots.busy >= slots.max

  type Verb = 'up' | 'down' | 'next' | 'start' | number
  const act = (id: string, verb: Verb) => {
    setMenu(null)
    const m = missions.find((x) => x.id === id)
    if (!m) return
    const [label, say, call] = verb === 'start' ? ['Starting…', `Starting ${m.title}…`, () => src.actions.missionStart(id)]
      : verb === 'next' ? ['Moving…', `Moving ${m.title} to next in line…`, () => src.actions.missionNext(id)]
        : ['Moving…', `Moving ${m.title}…`, () => src.actions.missionMove(id, verb)]
    const to = verb === 'next' ? 1 : verb === 'start' ? null : verb
    run(qid(m), 'queue', label, say, call, to === null ? undefined : { patch: (v) => moveMission(v, id, to) })
  }

  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('.ops-menu, .ops-run')) setMenu(null)
    }
    addEventListener('keydown', close)
    addEventListener('pointerdown', close)
    return () => { removeEventListener('keydown', close); removeEventListener('pointerdown', close) }
  }, [menu])

  // Place (1-based, among the other missions) under pointer y.
  const placeAt = (id: string, y: number) => {
    let to = 1
    for (const m of missions) {
      const el = rows.current.get(m.id)
      if (m.id === id || !el) continue
      const r = el.getBoundingClientRect()
      if (y > r.top + r.height / 2) to++
    }
    return to
  }
  const grab = (e: React.PointerEvent<HTMLSpanElement>, id: string) => {
    if (busy || e.button !== 0) return
    const el = rows.current.get(id)
    if (!el) return
    const handle = e.currentTarget
    const pid = e.pointerId
    const y0 = e.clientY
    const dy = y0 - el.getBoundingClientRect().top
    const begin = () => {
      try { handle.setPointerCapture(pid) } catch { /* pointer already gone */ }
      setMenu(null)
      setDrag({ id, to: missions.findIndex((m) => m.id === id) + 1, y: y0, dy })
    }
    if (e.pointerType === 'mouse') { e.preventDefault(); begin(); return }
    // Touch and pen: a long press starts the drag; moving first leaves the page to scroll.
    const t = setTimeout(begin, 350)
    const cancel = (ev: PointerEvent) => { if (ev.type !== 'pointermove' || Math.abs(ev.clientY - y0) > 8) stop() }
    const stop = () => { clearTimeout(t); handle.removeEventListener('pointermove', cancel); handle.removeEventListener('pointerup', cancel); handle.removeEventListener('pointercancel', cancel) }
    handle.addEventListener('pointermove', cancel)
    handle.addEventListener('pointerup', cancel)
    handle.addEventListener('pointercancel', cancel)
  }
  const move = (e: React.PointerEvent) => {
    if (!drag) return
    e.preventDefault()
    setDrag({ ...drag, y: e.clientY, to: placeAt(drag.id, e.clientY) })
  }
  const drop = () => {
    if (!drag) return
    const { id, to } = drag
    setDrag(null)
    if (to !== missions.findIndex((m) => m.id === id) + 1) act(id, to)
  }

  // The drop line sits before the mission at place `to` among the others, or after the last one.
  const others = drag ? missions.filter((m) => m.id !== drag.id) : []
  const lineBefore = drag ? (others[drag.to - 1]?.id ?? null) : null
  const lineAfter = drag && drag.to > others.length ? others.at(-1)?.id ?? null : null
  const dragged = drag && missions.find((m) => m.id === drag.id)
  const top = drag && box.current ? drag.y - drag.dy - box.current.getBoundingClientRect().top : 0
  let qn = 0

  // Gundam row: grip, position or glyph, title over a plain sub, meta; Run now and ⋯ on hover or focus.
  const more = (q: OpsQueued, n: number, last: boolean): Array<[string, () => void, boolean?]> =>
    q.kind === 'mission' ? [
      ['Next in line', () => act(q.id, 'next')],
      [full ? 'Start now, over cap' : 'Start now', () => act(q.id, 'start')],
      ['Move up', () => act(q.id, 'up'), n === 1],
      ['Move down', () => act(q.id, 'down'), last],
      ['Cancel mission', () => { setMenu(null); onCancel(q) }],
    ] : q.kind === 'routine' ? [
      ['Run now', () => { setMenu(null); onRoutine(q, 'run') }],
      [q.paused ? 'Resume' : 'Pause', () => { setMenu(null); onRoutine(q, q.paused ? 'resume' : 'pause') }],
    ] : [
      ['Edit job', () => { setMenu(null); onEdit(q) }],
      ['Drop job', () => { setMenu(null); onSkip(q) }],
    ]
  const gRow = (q: OpsQueued, n: number, ghost: boolean, last: boolean) => {
    const mission = q.kind === 'mission'
    const sub = mission ? ['mission', q.project].filter(Boolean).join(', ')
      : q.kind === 'routine' ? (q.paused ? 'routine, paused' : `routine, ${q.next ? when(q.next, now) : 'no next start'}`)
      : ['afk job', q.project, 'next afk go'].filter(Boolean).join(', ')
    const meta = mission ? (q.over_cap ? 'over cap' : 'queued') : q.kind === 'routine' ? (q.next && !q.paused ? clock(q.next) : 'paused') : 'afk'
    const mk = `more:${q.id}`
    const b = ghost ? '' : busyAs(qid(q))
    return (
      <div key={`${q.kind}-${q.id}${ghost ? '-ghost' : ''}`} ref={ghost || !mission ? undefined : (el) => { if (el) rows.current.set(q.id, el); else rows.current.delete(q.id) }}
        className={`ops-q og-q k-${q.kind}${q.paused ? ' paused' : ''}${ghost ? ' ghost' : ''}${drag?.id === q.id && !ghost ? ' lifted' : ''}${menu === q.id || menu === mk ? ' menu' : ''}`}
        style={ghost ? { top } : undefined} aria-hidden={ghost || undefined}>
        {mission
          ? <span className="ops-grip" title="Drag to reorder" aria-hidden="true" onPointerDown={(e) => grab(e, q.id)} onPointerMove={move} onPointerUp={drop} onPointerCancel={() => setDrag(null)}>⠿</span>
          : <span />}
        <span className="og-qi">{mission ? n : q.kind === 'routine' ? '↻' : '☾'}</span>
        <span className="og-qb"><b>{q.title}</b><span>{sub}</span></span>
        <span className="og-qm">{meta}</span>
        <span className="og-qa">
          {mission && (
            <span className="ops-runw">
              <button type="button" className="btn og-go ops-run" aria-haspopup="menu" aria-expanded={menu === q.id} disabled={busy} aria-busy={!!b || undefined}
                onClick={() => setMenu(menu === q.id ? null : q.id)}>{b || 'Run now'}</button>
              {menu === q.id && !ghost && <RunMenu slots={slots} full={full}
                onNext={() => act(q.id, 'next')} onStart={() => act(q.id, 'start')} />}
            </span>
          )}
          <span className="ops-runw">
            <button type="button" className="btn og-more ops-run" aria-label={`More on ${q.title}`} aria-haspopup="menu" aria-expanded={menu === mk}
              disabled={!!b || (mission && busy)} aria-busy={(!mission && !!b) || undefined}
              onClick={() => setMenu(menu === mk ? null : mk)}>{!mission && b ? b : '⋯'}</button>
            {menu === mk && !ghost && (
              <div className="ops-menu og-menu" role="menu">
                {more(q, n, last).map(([t, f, off]) => <button key={t} type="button" role="menuitem" disabled={off} onClick={f}>{t}</button>)}
              </div>
            )}
          </span>
        </span>
      </div>
    )
  }

  const row = (q: OpsQueued, ghost = false) => {
    const n = q.kind === 'mission' ? (ghost ? drag!.to : ++qn) : 0
    const mission = q.kind === 'mission'
    const last = mission && n === missions.length
    if (g) return gRow(q, n, ghost, Boolean(last))
    const b = ghost ? '' : busyAs(qid(q))
    const routineBtn = (verb: 'run' | 'pause' | 'resume', text: string) => (
      <button type="button" className="btn sm" disabled={!!b} aria-busy={b === ROUTINE_BUSY[verb] || undefined}
        onClick={() => onRoutine(q, verb)}>{b === ROUTINE_BUSY[verb] ? b.toUpperCase() : text}</button>
    )
    return (
      <div key={`${q.kind}-${q.id}${ghost ? '-ghost' : ''}`} ref={ghost || !mission ? undefined : (el) => { if (el) rows.current.set(q.id, el); else rows.current.delete(q.id) }}
        className={`ops-q k-${q.kind}${q.paused ? ' paused' : ''}${ghost ? ' ghost' : ''}${drag?.id === q.id && !ghost ? ' lifted' : ''}`}
        style={ghost ? { top } : undefined} aria-hidden={ghost || undefined}>
        {mission
          ? <span className="ops-grip" title="Drag to reorder" aria-hidden="true" onPointerDown={(e) => grab(e, q.id)} onPointerMove={move} onPointerUp={drop} onPointerCancel={() => setDrag(null)}>⠿</span>
          : <span />}
        <span className="ops-qi num">{mission ? n : q.kind === 'routine' ? '↻' : '☾'}</span>
        <span className="ops-qb">
          <span className="ops-qt">{q.kind === 'afk' ? 'afk · ' : ''}{q.title}</span>
          <span className="sm num">{queueWhen(q, now)}</span>
        </span>
        <span className="ops-qa">
          {mission && <>
            <button type="button" className="btn sm" aria-label={`Move ${q.title} up`} disabled={busy || n === 1} onClick={() => act(q.id, 'up')}>▲</button>
            <button type="button" className="btn sm" aria-label={`Move ${q.title} down`} disabled={busy || last} onClick={() => act(q.id, 'down')}>▼</button>
            <span className="ops-runw">
              <button type="button" className="btn sm p ops-run" aria-haspopup="menu" aria-expanded={menu === q.id} disabled={busy} aria-busy={!!b || undefined}
                onClick={() => setMenu(menu === q.id ? null : q.id)}>{b ? b.toUpperCase() : 'RUN ▾'}</button>
              {menu === q.id && !ghost && <RunMenu slots={slots} full={full}
                onNext={() => act(q.id, 'next')} onStart={() => act(q.id, 'start')} />}
            </span>
            <button type="button" className="btn sm" aria-label={`Cancel ${q.title}`} disabled={busy} onClick={() => onCancel(q)}>✕</button>
          </>}
          {q.kind === 'routine' && <>
            {q.paused ? routineBtn('resume', 'RESUME') : routineBtn('pause', 'PAUSE')}
            {routineBtn('run', 'RUN NOW')}
          </>}
          {q.kind === 'afk' && <>
            <button type="button" className="btn sm" disabled={!!b} onClick={() => onEdit(q)}>EDIT</button>
            <button type="button" className="btn sm" aria-label={`Skip ${q.title}`} disabled={!!b} onClick={() => onSkip(q)}>✕</button>
          </>}
        </span>
      </div>
    )
  }

  return (
    <section className={g ? 'og-pn og-qp' : 'pn'} aria-labelledby="oq">
      {g ? <>
        <h2 className="og-ph" id="oq"><span>Queue</span><span className="n">{queue.length}</span><span className="pc">O-02</span>
          <Link href="/desk" className="side">Add a mission</Link></h2>
        <div className="og-slots">
          <span className="k">slots</span>
          <span className="og-gauge" aria-hidden="true">{Array.from({ length: Math.max(slots.max, slots.busy) }, (_, i) => <i key={i} className={i < slots.busy ? 'on' : ''} />)}</span>
          <span>{slots.busy} of {slots.max} busy{over ? ', over cap' : ''}{missions[0] ? `, next: ${missions[0].title}` : ''}</span>
        </div>
        {queue.length === 0 && <div className="og-empty">Nothing waits to run.</div>}
      </> : <>
        <h2 className="ph" id="oq">
          <span>Queue</span>
          <span className="sm num">{qsum || 'empty'}<span className="ops-sep"> · </span>
            <span className={`ops-slots${over ? ' over' : full ? ' full' : ''}`}>slots {slots.busy}/{slots.max}<span className="ops-busy">{over ? ' over cap' : full ? ' busy' : ''}</span></span>
          </span>
        </h2>
        {queue.length === 0 && <div className="sub">Nothing waits to run.</div>}
        {missions.length > 0 && <div className="sub ops-qhelp">Missions start by position when a slot frees. Drag ⠿ or use ▲ ▼ to reorder.</div>}
      </>}
      <Said said={said} at="queue" />
      {onRescue && <CutRows cuts={cuts} busyAs={busyAs} onRescue={onRescue} g={g} />}
      <div className={`ops-ql${drag ? ' dragging' : ''}`} ref={box}>
        {queue.map((q) => (
          <Fragment key={`${q.kind}-${q.id}`}>
            {lineBefore === q.id && <i className="ops-qdrop" aria-hidden="true" />}
            {row(q)}
            {lineAfter === q.id && <i className="ops-qdrop" aria-hidden="true" />}
          </Fragment>
        ))}
        {dragged && row(dragged, true)}
      </div>
      {g && missions.length > 0 && <div className="og-foot">Drag ⠿ to reorder. Missions start by position when a slot frees.</div>}
    </section>
  )
}

// RUN ▾ (item_272, queue/compare.html option A): next in line is the default; start now
// runs past the run cap when every slot is busy.
export function RunMenu({ slots, full, onNext, onStart }: { slots: { busy: number; max: number }; full: boolean; onNext: () => void; onStart: () => void }) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => { first.current?.focus() }, [])
  const n = slots.busy + 1
  return (
    <div className="ops-menu" role="menu">
      <button type="button" role="menuitem" ref={first} className="on" onClick={onNext}>
        <b>Next in line</b><span>Moves to position 1, starts when a slot frees</span>
      </button>
      <button type="button" role="menuitem" className={full ? 'warn' : ''} onClick={onStart}>
        <b>{full ? 'Start now · over cap' : 'Start now'}</b>
        <span>{full ? `Runs now as a ${ordinal(n)} run (slots ${n}/${slots.max})` : `Takes the free slot (slots ${n}/${slots.max})`}</span>
      </button>
    </div>
  )
}

// The when column of a queue row: what kind of entry and when it starts.
export function queueWhen(q: OpsQueued, now: Date): string {
  const at = q.project ? ` · ${q.project}` : ''
  if (q.kind === 'mission') return `mission${at} · ${q.over_cap ? 'starting now, over cap' : 'when a slot frees'}`
  if (q.kind === 'routine') return q.paused ? 'routine · paused' : `routine · ${q.next ? when(q.next, now) : 'no next start'}`
  return `job${at} · next afk go`
}

// Edit an AFK job prompt in place (core PUT /api/afk).
export function AfkSheet({ job, src, onClose }: { job: OpsQueued; src: { actions: { afkRead: (id: string) => Promise<{ text: string }>; afkSave: (id: string, text: string) => Promise<unknown> } }; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    src.actions.afkRead(job.id).then((j) => setText(j.text), (e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [job.id, src])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [busy, onClose])
  const save = async () => {
    if (text === null) return
    setBusy(true)
    setError('')
    try {
      await src.actions.afkSave(job.id, text)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  return (
    <>
      <div className="scrim" onClick={busy ? undefined : onClose} aria-hidden="true" />
      <div className="sheet ops-afk" role="dialog" aria-modal="true" aria-labelledby="afk-t">
        <div className="grab" aria-hidden="true" />
        <h2 id="afk-t" className="sh">Edit AFK job</h2>
        <div className="sub num">local/state/afk/{job.id}</div>
        {text === null && !error && <div className="sub">Loading…</div>}
        {text !== null && <textarea className="field" aria-label="Job prompt" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />}
        {error && <div className="err" role="alert">{error}</div>}
        <div className="btns">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn p" onClick={save} disabled={busy || text === null || !text.trim()} aria-busy={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </>
  )
}

export type Dispatch = ReturnType<typeof dispatchOf>

// The live agent of a lane: its session or run id among the lane keys.
export const agentOf = (l: OpsLane, d: Dispatch) =>
  isLive(l) ? d.agents.find((a) => (a.session_id && l.keys.includes(a.session_id)) || (a.run_id && l.keys.includes(a.run_id))) : undefined

// Now card (item_274, phone): live runs then live sessions, each with OPEN to its chat, then
// one row per free run slot; the first names the mission that takes it.
function Now({ lanes, queue, dispatch, now, onOpen }: { lanes: OpsLane[]; queue: OpsQueued[]; dispatch: Dispatch; now: Date; onOpen: (l: OpsLane) => void }) {
  const live = lanes.filter(isLive)
  const runs = live.filter((l) => l.kind !== 'interactive')
  const sess = live.filter((l) => l.kind === 'interactive')
  const { busy, max } = dispatch.slots
  const free = Math.max(0, max - busy)
  const head = queue.find((q) => q.kind === 'mission')
  return (
    <section className="pn ops-nowc" aria-labelledby="on">
      <h2 className="ph" id="on">
        <span>Now</span>
        <span className="sm num">slots {busy}/{max}{sess.length > 0 && ` · ${sess.length === 1 ? 'session' : `${sess.length} sessions`} live`}</span>
      </h2>
      {!live.length && !free && <div className="sub">Nothing runs now.</div>}
      {[...runs, ...sess].map((l) => {
        const a = agentOf(l, dispatch)
        const s = l.kind === 'interactive'
        const meta = [
          s ? `${l.title === 'hub' ? 'hub ' : ''}session` : `run ${(runId(l) ?? l.id).slice(0, 8)}`,
          l.spans[0] ? age(l.spans[0].start, now) : '',
          usd(l.cost_usd),
        ].filter(Boolean).join(' · ')
        return (
          <div key={l.id} className={`ops-nl${s ? ' k-s' : ''}`}>
            <button type="button" className="ops-nb" onClick={() => onOpen(l)} title={l.title}>
              <span className="ops-nt"><span className="ops-glyph" aria-label={s ? 'session' : 'run'}>{GLYPH[l.kind]}</span>{l.title}</span>
              <span className="sm num">{meta}</span>
            </button>
            {a && <Link href={`/desk/${a.pid}`} className="btn sm p">OPEN</Link>}
          </div>
        )
      })}
      {Array.from({ length: free }, (_, i) => (
        <div key={i} className="ops-free num">slot {busy + i + 1} free{i === 0 && ` · next: ${head ? head.title : 'queue empty'}`}</div>
      ))}
    </section>
  )
}

function Day({ lanes, queue, day, today, now, scale, dispatch, onOpen }: { lanes: OpsLane[]; queue: OpsQueued[]; day: string; today: string; now: Date; scale: Scale; dispatch: Dispatch; onOpen: (l: OpsLane) => void }) {
  const isToday = day === today
  const nowH = parisHour(now)
  const ax = axis(lanes, isToday, nowH, scale)
  const step = ax[1] - ax[0] > 14 ? 2 : 1
  const ticks = Array.from({ length: ax[1] - ax[0] + 1 }, (_, i) => ax[0] + i)
  const labels = ticks.filter((h) => (h - ax[0]) % step === 0 && h < ax[1])
  // Routines due later today: dashed marks after the now line.
  const planned = isToday ? queue.filter((q) => q.next && parisDay(new Date(q.next)) === day && Date.parse(q.next) > now.getTime()) : []
  if (!lanes.length && !planned.length) return <div className="sub">Nothing ran on this day.</div>
  const grid = ticks.map((h) => <i key={h} className="ops-grid" style={{ left: pct(h, ax) }} />)
  const nowLine = isToday && <i className="ops-now" style={{ left: pct(nowH, ax) }} aria-hidden="true" />
  let slot = 0
  return (
    <div className="ops-tl">
      <div className="ops-row ops-axis" aria-hidden="true">
        <span className="ops-lh">Lane</span>
        <div className="ops-track">
          {labels.map((h) => <span key={h} className={`ops-tick num${(h - ax[0]) % 3 ? ' minor' : ''}`} style={{ left: pct(h, ax) }}>{String(h).padStart(2, '0')}<span className="ops-mm">:00</span></span>)}
          {isToday && <span className="ops-nowtag num" style={{ left: pct(nowH, ax) }}>▼<span className="ops-mm"> now {clock(now)}</span></span>}
        </div>
      </div>
      {groups(lanes).map((g) => (
        <div key={g.project} className="ops-grp">
          <div className="ops-gh">{g.project} · {g.lanes.length} {g.lanes.length === 1 ? 'lane' : 'lanes'}</div>
          {g.lanes.map((l) => {
            const live = isLive(l)
            const a = agentOf(l, dispatch)
            const rid = runId(l)
            const tag = live ? (l.kind === 'interactive' ? (l.title === 'hub' ? 'hub' : 'session') : `S${++slot}`) : ''
            return (
              <div key={l.id} className={`ops-row${live ? ' is-live' : ''}`}>
                <button type="button" className="ops-name" onClick={() => onOpen(l)} title={l.title}>
                  <span className="ops-glyph" aria-label={l.kind === 'interactive' ? 'session' : 'run'}>{GLYPH[l.kind]}</span>
                  <span className="ops-lt">{l.title}</span>
                  {l.signal?.open && <span className={`ops-sig tool c-${l.signal.level === 'question' || l.signal.level === 'blocked' ? 'n' : 't'}`} title={`${l.signal.level}: ${l.signal.text}`}>{signalTag(l.signal)}</span>}
                </button>
                <div className="ops-track" onClick={() => onOpen(l)}>
                  {grid}
                  {l.spans.map((sp, i) => {
                    const a0 = parisHour(sp.start), a1 = parisHour(sp.end) || 24
                    const last = i === l.spans.length - 1 && live
                    return <i key={i} className={`ops-span st-${sp.state}${last ? ' live' : ''}`} style={{ left: pct(a0, ax), width: `calc(${pct(a1, ax)} - ${pct(a0, ax)})` }} title={`${sp.state} ${clock(sp.start)}–${clock(sp.end)}`} />
                  })}
                  {nowLine}
                  {live && isToday && (
                    <span className="ops-live num" style={{ left: `calc(${pct(nowH, ax)} + 8px)` }}>
                      {a && <Link href={`/desk/${a.pid}`} className="ops-open" onClick={(e) => e.stopPropagation()}>OPEN</Link>}
                      <span className="ops-lm">{[tag, (rid ?? l.id).slice(0, 8), l.spans[0] ? age(l.spans[0].start, now) : '', usd(l.cost_usd)].filter(Boolean).join(' · ')}</span>
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ))}
      {planned.length > 0 && (
        <div className="ops-grp">
          <div className="ops-gh">planned · {planned.length}</div>
          {planned.map((q) => (
            <div key={q.id} className="ops-row">
              <span className="ops-name"><span className="ops-glyph">↻</span><span className="ops-lt">{q.title}</span></span>
              <div className="ops-track">
                {grid}
                <i className="ops-span planned" style={{ left: pct(parisHour(q.next!), ax), width: `calc(${pct(parisHour(q.next!) + 0.25, ax)} - ${pct(parisHour(q.next!), ax)})` }} title={clock(q.next!)} />
                {nowLine}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// Week: one row per day on the same axis and row height as Day, every lane's spans overlaid.
const LAYER: Record<string, number> = { idle: 0, working: 1, waiting: 2, done: 3, stuck: 4, failed: 5 }
export function Week({ days, lanes, today, now, scale, onDay }: { days: string[]; lanes: OpsLane[]; today: string; now: Date; scale: Scale; onDay: (d: string) => void }) {
  const nowH = parisHour(now)
  const ax = axis(lanes, days.includes(today), nowH, scale)
  const step = ax[1] - ax[0] > 14 ? 2 : 1
  const ticks = Array.from({ length: ax[1] - ax[0] + 1 }, (_, i) => ax[0] + i)
  const labels = ticks.filter((h) => (h - ax[0]) % step === 0 && h < ax[1])
  const grid = ticks.map((h) => <i key={h} className="ops-grid" style={{ left: pct(h, ax) }} />)
  return (
    <div className="ops-tl ops-wk">
      <div className="ops-row ops-axis" aria-hidden="true">
        <span className="ops-lh">Day</span>
        <div className="ops-track">
          {labels.map((h) => <span key={h} className={`ops-tick num${(h - ax[0]) % 3 ? ' minor' : ''}`} style={{ left: pct(h, ax) }}>{String(h).padStart(2, '0')}<span className="ops-mm">:00</span></span>)}
        </div>
      </div>
      {days.map((d) => {
        const ls = lanes.filter((l) => l.day === d)
        const s = stats(ls)
        const future = d > today
        const spans = ls.flatMap((l) => l.spans.map((sp) => ({ ...sp, live: isLive(l) && sp === l.spans.at(-1) })))
          .sort((x, y) => (LAYER[x.state] ?? 1) - (LAYER[y.state] ?? 1))
        return (
          <div key={d} className={`ops-row ops-wrow${future ? ' future' : ''}${d === today ? ' is-today' : ''}`}>
            <button type="button" className="ops-name" disabled={future} onClick={() => onDay(d)}>
              <span className="ops-lt"><b>{fmt(WEEKDAY, `${d}T12:00:00Z`)} {d.slice(8)}</b></span>
              {!future && <span className="ops-wst num">{s.lanes ? `${s.lanes} lanes · ${hours(s.active_s)}h · ${usd(s.cost)}` : '—'}</span>}
            </button>
            <div className="ops-track" onClick={future ? undefined : () => onDay(d)}>
              {grid}
              {spans.map((sp, i) => {
                const a0 = parisHour(sp.start), a1 = parisHour(sp.end) || 24
                return <i key={i} className={`ops-span st-${sp.state}${sp.live && d === today ? ' live' : ''}`} style={{ left: pct(a0, ax), width: `calc(${pct(a1, ax)} - ${pct(a0, ax)})` }} />
              })}
              {d === today && <i className="ops-now" style={{ left: pct(nowH, ax) }} aria-hidden="true" />}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// Lane detail (item_273, lane option C): a header card with the checkout and its diff, then
// tabs. Run holds the props and the run report; Changes and Commits show the git work, read
// live from GET /api/changes for a live lane and from the stored run report once it ended.
type LaneTab = 'run' | 'changes' | 'commits'

function LaneSheet({ lane, now, pid, onClose }: { lane: OpsLane; now: Date; pid?: number; onClose: () => void }) {
  const src = useSource()
  const rid = runId(lane)
  const live = isLive(lane)
  const [rep, setRep] = useState<RunReport | null | undefined>(rid ? undefined : null)
  const [chg, setChg] = useState<Changes | null>(null)
  const [tab, setTab] = useState<LaneTab>('run')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!rid) return
    let on = true
    src.run(rid).then((r) => { if (on) setRep(r ?? null) }, () => { if (on) setRep(null) })
    return () => { on = false }
  }, [src, rid])
  useEffect(() => {
    if (!live || !lane.cwd) return
    let on = true
    src.changes(lane.cwd).then((c) => { if (on) setChg(c ?? null) }, () => { if (on) setChg(null) })
    return () => { on = false }
  }, [src, live, lane.cwd])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onClose])
  const path = chg?.cwd ?? lane.cwd ?? rep?.worktree ?? ''
  const diff = chg?.diffstat ?? rep?.diffstat ?? null
  const commits = chg ? chg.commits : (rep?.commits ?? []).map(oneline)
  const branch = chg ? chg.branch : rep?.branch ?? ''
  const git = Boolean(chg || diff || commits.length)
  const shown: LaneTab = git ? tab : 'run'
  const props: Array<[string, string]> = [
    ['Project', lane.project], ['Kind', lane.kind], ['State', endText(lane.state, lane.end)], ['Account', lane.account],
    ...(lane.model ? [['Model', lane.model] as [string, string]] : []),
    ['Span', lane.spans.length ? `${clock(lane.spans[0].start)}–${live ? clock(now) : clock(lane.spans.at(-1)!.end)}` : '—'],
    ['Active', `${hours(lane.active_s)}h`], ['Waiting on you', `${hours(lane.wait_s)}h`],
    ['Cost', usd(rep?.cost_usd ?? lane.cost_usd)], ['Tokens', lane.tokens.toLocaleString('en-GB')], ['Commits', String(lane.commits)],
    ...(rid ? [['Run', rid] as [string, string]] : []),
  ]
  const copy = () => {
    void navigator.clipboard?.writeText(path).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }, () => {})
  }
  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div className="sheet ops-sheet" role="dialog" aria-modal="true" aria-labelledby="ols">
        <div className="grab" aria-hidden="true" />
        <h2 id="ols" className="sh">{lane.kind === 'interactive' ? '◉' : '▷'} {lane.title}</h2>
        <div className="ops-strip">
          {lane.spans.map((sp, i) => <i key={i} className={`st-${sp.state}`} style={{ flex: Math.max(1, Date.parse(sp.end) - Date.parse(sp.start)) }} title={sp.state} />)}
        </div>
        {path && (
          <div className="ls-head num">
            <span className="ls-path" title={path}>{shortPath(path)}</span>
            {diff && <span className="ls-tot">{diff.files} {diff.files === 1 ? 'file' : 'files'} · <b className="ls-add">+{diff.insertions}</b> <b className="ls-del">-{diff.deletions}</b></span>}
          </div>
        )}
        {git && (
          <div className="ls-tabs" role="tablist" aria-label="Lane">
            {(['run', 'changes', 'commits'] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={shown === t} className={shown === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t === 'commits' ? `COMMITS ${commits.length}${chg?.more ? '+' : ''}` : t.toUpperCase()}
              </button>
            ))}
          </div>
        )}
        {shown === 'run' && <>
          <dl className="props">{props.map(([k, v]) => [<dt key={`${k}-t`}>{k}</dt>, <dd key={`${k}-d`}>{v}</dd>])}</dl>
          {rid && rep === undefined && <div className="sub">Loading the run report…</div>}
          {rep && <RunSignals signals={rep.signals} label={rep.label || lane.title} />}
          {rep && <><div className="sub">Run report · {rep.end ? <span className="c-n">{endText(rep.status, rep.end)}</span> : rep.status}</div><div className="quote md">{rep.report ? <Reply text={rep.report} /> : 'No report.'}</div>{rep.spend && <div className="sm num">{spendText(rep)}</div>}</>}
          {rid && rep === null && <div className="sub">No run report for this run.</div>}
        </>}
        {shown === 'changes' && <>
          <div className="ls-card num">
            <div className="ls-br"><span className="ls-bn">{branch || 'detached HEAD'}</span>{chg && <span className="sub">↑{chg.ahead} ↓{chg.behind} {chg.base}</span>}</div>
            {chg && chg.uncommitted > 0 && <div className="ls-dirty">● {chg.uncommitted} uncommitted</div>}
          </div>
          {diff ? <Files d={diff} /> : <div className="empty">No diff stat for this run.</div>}
        </>}
        {shown === 'commits' && (
          commits.length ? (
            <ul className="ls-commits num">
              {commits.map((c) => <li key={c.sha}><span className="ls-sha">{c.sha}</span><span className="ls-subj" title={c.subject}>{c.subject}</span>{c.time && <span className="sub">{clock(c.time)}</span>}</li>)}
              {chg?.more && <li className="sub">More commits on the branch.</li>}
            </ul>
          ) : <div className="empty">No commits on this branch.</div>
        )}
        <div className="btns">
          {pid !== undefined && <Link href={`/desk/${pid}`} className="btn p">OPEN</Link>}
          {path && <button type="button" className="btn" onClick={copy}>{copied ? 'COPIED' : 'COPY PATH'}</button>}
          <button type="button" className="btn" onClick={onClose}>CLOSE</button>
        </div>
      </div>
    </>
  )
}

// Per-file rows: the path cut at the start, the counts, and a bar scaled to the largest file.
export function Files({ d }: { d: DiffStat }) {
  const max = Math.max(1, ...d.per_file.map((f) => f.insertions + f.deletions))
  return (
    <ul className="ls-files num">
      {d.per_file.map((f) => (
        <li key={f.path}>
          <span className="ls-fp" title={f.path}>{`\u200e${f.path}\u200e`}</span>
          <span className="ls-fn"><b className="ls-add">+{f.insertions}</b> <b className="ls-del">-{f.deletions}</b></span>
          <span className="ls-bar" aria-hidden="true"><i className="add" style={{ width: `${(f.insertions / max) * 100}%` }} /><i className="del" style={{ width: `${(f.deletions / max) * 100}%` }} /></span>
        </li>
      ))}
      {d.truncated && <li className="sub">{d.files - d.per_file.length} more files.</li>}
    </ul>
  )
}
