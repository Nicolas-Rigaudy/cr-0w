// Ops in gundam (item_304, design-system/ops): one plate level. Laptop is the timeline and totals
// on the left, the selected lane and the queue on the right. Phone is a stat strip and four
// segments; a lane opens as a page with ‹ Ops and a 44px action bar.
import { Fragment, useEffect, useState } from 'react'
import {
  axis, clock, endText, groups, hhmm, hours, isLive, isoWeek, opsKind, opsTag, parisDay, parisHour, runId, shiftDay, spendText, usd,
  type OpsLane, type OpsQueued, type OpsSpan, type RunReport, type Scale,
} from '../data/ops'
import type { Snapshot } from '../data/useData'
import { POLICY, accountLabel, accountLanes, type AccountLane, type HeldMission } from '../data/accountLanes'
import { RunSignals } from '../ui/RunSignals'
import { Link, navigate } from '../router'
import { Sep } from '../ui/Sep'
import { Sheet, type Confirm } from '../ui/Sheet'
import { LAPTOP, useMedia } from '../ui/useMedia'
import { AfkSheet, Queue, Said, Week, agentOf, age, dayLabel, pct, useOps, type Dispatch } from './Ops'

const stopId = (l: OpsLane) => `stop:${l.id}`

type Tab = 'now' | 'queue' | 'lanes' | 'totals'

// The lane shown first: waits on you, then stuck, then live, then the first lane.
export function pick(ls: OpsLane[]): OpsLane | undefined {
  return ls.find((l) => l.state === 'needs') ?? ls.find((l) => l.state === 'stuck') ?? ls.find(isLive) ?? ls[0]
}

// The block colour of a span: live work in the accent, waits and stalls in yellow, failures in
// red, finished work neutral. Idle stretches draw nothing.
export function blockOf(l: OpsLane, sp: OpsSpan, last: boolean): string | null {
  switch (sp.state) {
    case 'idle': return null
    case 'waiting': case 'stuck': return 'n'
    case 'failed': return 'f'
    case 'working': return last && isLive(l) ? 'w' : 'd'
    default: return 'd'
  }
}

// One line on why the lane needs a look, or nothing.
export function wellOf(l: OpsLane, now: Date): string {
  const at = (st: OpsSpan['state']) => [...l.spans].reverse().find((s) => s.state === st)
  if (l.state === 'needs') { const s = at('waiting'); return s ? `Waits on you since ${clock(s.start)}.` : 'Waits on you.' }
  if (l.state === 'stuck') { const s = at('stuck'); return s ? `No progress for ${age(s.start, now)}, since ${clock(s.start)}.` : 'No progress.' }
  if (l.state === 'failed') { const s = at('failed'); return s ? `Failed at ${clock(s.start)}.` : 'Failed.' }
  if (l.end) { const t = endText(l.state, l.end); return `${t[0].toUpperCase()}${t.slice(1)}.` }
  return ''
}

const Tag = ({ l }: { l: OpsLane }) => { const t = opsTag(l); return <span className="og-tag" data-tone={t.tone}>{t.tag}</span> }

function useReport(l: OpsLane | undefined, src: ReturnType<typeof useOps>['src']) {
  const rid = l ? runId(l) : undefined
  const [rep, setRep] = useState<RunReport | null | undefined>(undefined)
  useEffect(() => {
    if (!rid) { setRep(null); return }
    let on = true
    setRep(undefined)
    src.run(rid).then((r) => { if (on) setRep(r ?? null) }, () => { if (on) setRep(null) })
    return () => { on = false }
  }, [src, rid])
  return rep
}

export function OpsG({ snap, refresh }: { snap: Snapshot; refresh?: () => Promise<void> }) {
  const o = useOps(snap, refresh)
  const { src, now, today, project, mode, setMode, day, setDay, by, setBy, view, data, error, open, setOpen, sheet, setSheet,
    query, lanes, totals, dispatch, s, queue, step, cancel, edit, setEdit, routine, skip, scale, setScale, act, busyAs, said, cuts, rescue } = o
  const laptop = useMedia(LAPTOP)
  const current = mode === 'day' ? day === today : isoWeek(day) === isoWeek(today)
  const [tab, setTab] = useState<Tab | null>(null)
  const scope = lanes.filter((l) => mode === 'week' || l.day === day)
  const live = scope.filter(isLive)
  const shown: Tab = tab ?? (current && live.length ? 'now' : 'lanes')
  const sel = laptop ? (open && scope.some((l) => l.id === open.id) ? open : pick(scope)) : open
  const rep = useReport(sel ?? undefined, src)
  const accts = accountLanes(snap, lanes.filter((l) => l.day === today))
  const [menu, setMenu] = useState(false)
  useEffect(() => { setMenu(false) }, [sel?.id])

  const stuck = scope.filter((l) => l.state === 'stuck').length
  const label = mode === 'day'
    ? (day === today ? `Today, ${dayLabel(day)}` : dayLabel(day))
    : `Week ${isoWeek(day).slice(6)}, ${dayLabel(data?.days[0] ?? day)}`
  const later = shiftDay(day, step) > today && (mode === 'day' || isoWeek(shiftDay(day, step)) > isoWeek(today))

  const seg = <T extends string>(name: string, val: T, set: (v: T) => void, opts: ReadonlyArray<readonly [T, string]>) => (
    <span className="og-seg" role="tablist" aria-label={name}>
      {opts.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={val === k} className={val === k ? 'on' : ''} onClick={() => set(k)}>{t}</button>)}
    </span>
  )

  const stop = (l: OpsLane) => {
    const a = agentOf(l, dispatch)
    const rid = runId(l)
    const session = l.kind === 'interactive'
    if (session ? !a : !rid) return undefined
    return () => setSheet({
      title: `Stop ${l.title}?`,
      lead: session ? 'The session ends. Its chat stays in the log.' : 'The run stops where it is. Its worktree stays.',
      target: [['Lane', l.title], ['Project', l.project], ...(rid ? [['Run', rid.slice(0, 8)] as [string, string]] : [])],
      note: session ? `POST /sessions/${a!.pid}/stop` : `crow runs stop ${rid!.slice(0, 8)}`,
      ok: 'Stop',
      danger: true,
      run: async () => act(stopId(l), 'lane', 'Stopping…', `Stopping ${l.title}…`, () => (session ? src.actions.stop(a!.pid) : src.actions.stopRun(rid!))),
    } satisfies Confirm)
  }
  const stopBtn = (l: OpsLane, st: () => void) => {
    const b = busyAs(stopId(l))
    return <button type="button" className="btn og-x" onClick={st} disabled={!!b} aria-busy={!!b || undefined}>{b || 'Stop'}</button>
  }
  const path = (l: OpsLane) => l.cwd ?? rep?.worktree ?? ''
  const more = (l: OpsLane): Array<[string, () => void]> => [
    ...(path(l) ? [['Copy path', () => { void navigator.clipboard?.writeText(path(l)); setMenu(false) }] as [string, () => void]] : []),
    [project ? 'Show all projects' : `Only ${l.project}`, () => { setMenu(false); navigate(project ? '/ops' : `/ops?project=${encodeURIComponent(l.project)}`) }],
  ]

  const facts = (l: OpsLane, phone: boolean): Array<[string, string]> => {
    const rid = runId(l)
    const kind = l.kind === 'interactive' ? 'session' : l.kind
    const id = rid ? rid.slice(0, 8) : l.title === 'hub' ? 's-hub' : l.id.slice(0, 8)
    const started = l.spans[0] ? clock(l.spans[0].start) : 'not yet'
    const cost = usd(rep?.cost_usd ?? l.cost_usd)
    return phone
      ? [['kind', kind], ['id', id], ['project', l.project], ['active', hhmm(l.active_s)], ['cost', cost], ['account', l.account]]
      : [['kind', kind], ['id', id], ['active', hhmm(l.active_s)], ['project', l.project], ['started', started], ['cost', cost]]
  }
  const report = (l: OpsLane) => runId(l) && (
    rep === undefined ? <div className="og-empty">Loading the run report…</div>
      : rep ? <><RunSignals signals={rep.signals} label={rep.label || l.title} /><pre className="og-rep">{rep.report || 'No report.'}</pre>{rep.spend && <div className="sm num">{spendText(rep)}</div>}</>
        : <div className="og-empty">No run report for this run.</div>
  )

  // Laptop detail: title, tag, Open in Desk, Stop, ⋯; the well; the facts; the run report.
  const detail = (l: OpsLane) => {
    const a = agentOf(l, dispatch)
    const st = isLive(l) ? stop(l) : undefined
    const well = wellOf(l, now)
    return (
      <section className="og-pn og-det" aria-labelledby="odt">
        <div className="og-dh">
          <h2 id="odt" title={l.title}>{l.title}</h2>
          <Tag l={l} />
          <span className="og-acts">
            {a && <Link href={`/desk/${a.pid}`} className="btn og-go">Open in Desk</Link>}
            {st && stopBtn(l, st)}
            <span className="og-mw">
              <button type="button" className="btn og-more" aria-label={`More on ${l.title}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
              {menu && <div className="og-menu" role="menu">{more(l).map(([t, f]) => <button key={t} type="button" role="menuitem" onClick={f}>{t}</button>)}</div>}
            </span>
          </span>
        </div>
        <Said said={said} at="lane" />
        {well && <div className="og-well">{well}</div>}
        <dl className="og-fx">{facts(l, false).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {runId(l) && <><h3 className="og-h3">Run report{rep ? <span className={rep.end ? 'pc c-n' : 'pc'}>{endText(rep.status, rep.end)}</span> : null}</h3>{report(l)}</>}
      </section>
    )
  }

  // Phone lane page: ‹ Ops, title with tag and ⋯, sub, well, facts, report, 44px bar.
  if (!laptop && open) {
    const l = open
    const a = agentOf(l, dispatch)
    const st = isLive(l) ? stop(l) : undefined
    const well = wellOf(l, now)
    const sub = [l.kind === 'interactive' ? 'session' : l.kind, `on ${l.project}`].join(' ') + (l.spans[0] ? `, started ${clock(l.spans[0].start)}` : '')
    return (
      <>
        <div className="og og-m og-page">
          <button type="button" className="og-back" onClick={() => setOpen(null)}>‹ Ops</button>
          <div className="og-dh">
            <h1 title={l.title}>{l.title}</h1>
            <Tag l={l} />
            <span className="og-mw">
              <button type="button" className="btn og-more" aria-label={`More on ${l.title}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
              {menu && <div className="og-menu" role="menu">{more(l).map(([t, f]) => <button key={t} type="button" role="menuitem" onClick={f}>{t}</button>)}</div>}
            </span>
          </div>
          <div className="og-sub">{sub}</div>
          <Said said={said} at="lane" />
          {well && <div className="og-well">{well}</div>}
          <section className="og-pn" aria-label="Facts">
            <dl className="og-kv">{facts(l, true).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>
          {runId(l) && (
            <section className="og-pn" aria-labelledby="orp">
              <h2 className="og-ph" id="orp"><span>Run report</span>{rep && <span className={rep.end ? 'pc c-n' : 'pc'}>{endText(rep.status, rep.end)}</span>}</h2>
              {report(l)}
            </section>
          )}
          <div className="pbar">
            {a ? <Link href={`/desk/${a.pid}`} className="btn og-p">Open in Desk</Link>
              : path(l) ? <button type="button" className="btn og-p" onClick={() => { void navigator.clipboard?.writeText(path(l)) }}>Copy path</button> : null}
            {st && stopBtn(l, st)}
          </div>
        </div>
        {sheet && <Sheet c={sheet} onClose={() => setSheet(null)} />}
      </>
    )
  }

  const timeline = (
    <section className="og-pn og-tl" aria-labelledby="otl">
      <h2 className="og-ph" id="otl"><span>Timeline</span><span className="n">{scope.length} lanes</span><span className="pc">O-01</span>
        <span className="side">{seg<Scale>('Time scale', scale, setScale, [['work', '08-20'], ['full', '24 h']])}</span></h2>
      {error && <div className="err" role="alert">{error}</div>}
      {!data && !error && <div className="og-empty">Loading…</div>}
      {view && (
        <div key={view.mode} className={view.query !== query ? 'ops-stale' : undefined}>
          {view.mode === 'day'
            ? <GDay lanes={lanes} queue={queue} accts={accts} day={view.day} today={today} now={now} scale={scale} sel={laptop ? sel?.id : undefined} onOpen={setOpen} />
            : <Week days={view.data.days} lanes={lanes} today={today} now={now} scale={scale} onDay={(d) => { setDay(d); setMode('day') }} />}
        </div>
      )}
      <div className="og-legend" aria-label="Legend">
        <span><i className="og-sw d" />done</span>
        <span><i className="og-sw w" />working</span>
        <span><i className="og-sw n" />needs you or stuck</span>
        <span><i className="og-sw f" />failed</span>
        <span><i className="og-sw p" />planned</span>
        <span className="side">Paris time, now {clock(now)}</span>
      </div>
    </section>
  )

  const all = totals.reduce((x, t) => ({ lanes: x.lanes + t.lanes, active_s: x.active_s + t.active_s, wait_s: x.wait_s + t.wait_s, stuck: x.stuck + t.stuck, failed: x.failed + t.failed, cost: x.cost + t.cost_usd }),
    { lanes: 0, active_s: 0, wait_s: 0, stuck: 0, failed: 0, cost: 0 })
  const totalsPlate = (
    <section className="og-pn og-tot" aria-labelledby="ot">
      <h2 className="og-ph" id="ot"><span>Totals</span><span className="n">{mode === 'day' ? dayLabel(day) : `Week ${isoWeek(day).slice(6)}`}</span><span className="pc">O-03</span>
        <span className="side">{seg('Group by', by, setBy, [['project', 'Project'], ['kind', 'Kind']] as const)}</span></h2>
      {totals.length === 0 ? <div className="og-empty">Nothing ran.</div> : (
        <table className="og-table">
          <thead><tr>{laptop
            ? <><th>{by}</th><th>lanes</th><th>active h</th><th>wait h</th><th>stuck</th><th>failed</th><th>cost</th></>
            : <><th>{by}</th><th>active h</th><th>failed</th><th>cost</th></>}</tr></thead>
          <tbody>
            {totals.map((t) => (
              <tr key={t.name}>{laptop
                ? <><td>{t.name}</td><td>{t.lanes}</td><td>{hours(t.active_s)}</td><td>{hours(t.wait_s)}</td>
                  <td className={t.stuck ? 'c-f' : ''}>{t.stuck}</td><td className={t.failed ? 'c-f' : ''}>{t.failed}</td><td>{usd(t.cost_usd)}</td></>
                : <><td>{t.name}</td><td>{hours(t.active_s)}</td><td className={t.failed ? 'c-f' : ''}>{t.failed}</td><td>{usd(t.cost_usd)}</td></>}</tr>
            ))}
          </tbody>
          <tfoot>
            <tr>{laptop
              ? <><td>All</td><td>{all.lanes}</td><td>{hours(all.active_s)}</td><td>{hours(all.wait_s)}</td><td>{all.stuck}</td><td>{all.failed}</td><td>{usd(all.cost)}</td></>
              : <><td>All</td><td>{hours(all.active_s)}</td><td>{all.failed}</td><td>{usd(all.cost)}</td></>}</tr>
          </tfoot>
        </table>
      )}
    </section>
  )

  const queuePlate = (
    <Queue g queue={queue} qsum="" now={now} slots={dispatch.slots} src={src} act={act} busyAs={busyAs} said={said}
      onCancel={cancel} onRoutine={routine} onEdit={setEdit} onSkip={skip} cuts={cuts} onRescue={rescue} />
  )

  const head = (
    <div className="og-head">
      <h1>Ops</h1>
      <span className="pc">O-00</span>
      {seg('View', mode, setMode, [['day', 'Day'], ['week', 'Week']] as const)}
      <div className="og-step">
        <button type="button" className="btn" aria-label="Earlier" onClick={() => setDay(shiftDay(day, -step))}>‹</button>
        <span>{label}</span>
        <button type="button" className="btn" aria-label="Later" disabled={later} onClick={() => setDay(shiftDay(day, step) > today ? today : shiftDay(day, step))}>›</button>
      </div>
      {project && (
        <button type="button" className="og-chip" onClick={() => navigate('/ops')} aria-label={`Clear filter ${project}`}>{project} <span aria-hidden="true">×</span></button>
      )}
      {laptop && <span className="og-sum">
        <span className="k">lanes</span> {s.lanes}<Sep /><span className="k">active</span> {hhmm(s.active_s)}<Sep /><span className="k">cost</span> {usd(s.cost)}
      </span>}
      {laptop && s.failed > 0 && <span className="og-tag og-al" data-tone="f">{s.failed} FAILED</span>}
      {laptop && stuck > 0 && <span className="og-tag og-al" data-tone="n">{stuck} STUCK</span>}
    </div>
  )

  return (
    <>
      {laptop ? (
        <div className="og og-lp">
          {head}
          <div className="og-col">{timeline}{totalsPlate}</div>
          <div className="og-col">{sel && detail(sel)}{queuePlate}</div>
        </div>
      ) : (
        <div className="og og-m">
          {head}
          <dl className="og-strip">
            <div><dt>lanes</dt><dd>{s.lanes}</dd></div>
            <div><dt>active</dt><dd>{hhmm(s.active_s)}</dd></div>
            <div><dt>cost</dt><dd>{usd(s.cost)}</dd></div>
            <div><dt>failed</dt><dd className={s.failed ? 'c-f' : ''}>{s.failed}</dd></div>
          </dl>
          <div className="og-tabs" role="tablist" aria-label="Section">
            {([['now', 'Now', live.length], ['queue', 'Queue', queue.length], ['lanes', 'Lanes', scope.length], ['totals', 'Totals', null]] as const).map(([k, t, n]) => (
              <button key={k} type="button" role="tab" aria-selected={shown === k} className={shown === k ? 'on' : ''} onClick={() => setTab(k)}>
                {t}{n !== null && <span className="n">{n}</span>}
              </button>
            ))}
          </div>
          {shown === 'now' && <NowG lanes={live} queue={queue} accts={accts} dispatch={dispatch} now={now} onOpen={setOpen} />}
          {shown === 'queue' && queuePlate}
          {shown === 'lanes' && timeline}
          {shown === 'totals' && totalsPlate}
        </div>
      )}
      {sheet && <Sheet c={sheet} onClose={() => setSheet(null)} />}
      {edit && <AfkSheet job={edit} src={src} onClose={() => setEdit(null)} />}
    </>
  )
}

// Phone Now: live lanes with tag, title and a plain sub; Open on a lane that waits on you; then
// the free slot and what takes it.
export function NowG({ lanes, queue, accts, dispatch, now, onOpen }: { lanes: OpsLane[]; queue: OpsQueued[]; accts?: { accounts: AccountLane[]; unplaced: HeldMission[] }; dispatch: Dispatch; now: Date; onOpen: (l: OpsLane) => void }) {
  const { busy, max } = dispatch.slots
  const free = Math.max(0, max - busy)
  // A mission the tick holds never takes a free slot (item_439).
  const held = new Set(accts ? [...accts.accounts.flatMap((a) => a.held), ...accts.unplaced].map((h) => h.id) : [])
  const head = queue.find((q) => q.kind === 'mission' && !held.has(q.id) && !q.reason?.startsWith('held: '))
  return (
    <section className="og-pn og-now" aria-labelledby="on">
      <h2 className="og-ph" id="on"><span>Now</span><span className="n">{lanes.length}</span><span className="pc">O-04</span></h2>
      {accts?.accounts.map((a) => (
        <div key={`acct-${a.name}`} className="og-row og-nr og-acct">
          <span className="og-rb">
            <span className="og-tag" data-tone={a.tone}>{a.tag}</span>
            <span className="og-rt"><b>{accountLabel(a)}</b><span>{[a.reset ? `resets ${clock(a.reset)}` : '', POLICY[a.policy] ?? a.policy, a.held.length ? `${a.held.length} held on it` : ''].filter(Boolean).join(' · ')}</span></span>
          </span>
        </div>
      ))}
      {accts && [...accts.accounts.flatMap((a) => a.held), ...accts.unplaced].map((h) => (
        <div key={`held-${h.id}`} className="og-row og-nr og-held">
          <span className="og-rb">
            <span className="og-tag" data-tone="x">HELD</span>
            <span className="og-rt"><b>{h.title}</b><span>held {clock(h.since)} · {h.reason}</span></span>
          </span>
        </div>
      ))}
      {!lanes.length && <div className="og-empty">Nothing runs now.</div>}
      {lanes.map((l) => {
        const a = l.state === 'needs' ? agentOf(l, dispatch) : undefined
        const sub = [l.kind === 'interactive' ? 'session' : l.kind, l.spans[0] ? age(l.spans[0].start, now) : '', usd(l.cost_usd)].filter(Boolean).join(', ')
        return (
          <div key={l.id} className="og-row og-nr">
            <button type="button" className="og-rb" onClick={() => onOpen(l)} title={l.title}>
              <Tag l={l} />
              <span className="og-rt"><b>{l.title}</b><span>{sub}</span></span>
            </button>
            {a && <Link href={`/desk/${a.pid}`} className="btn og-go">Open</Link>}
          </div>
        )
      })}
      {free > 0 && <div className="og-well">Slot {busy + 1} free. Next: {head ? head.title : 'queue empty'}.</div>}
    </section>
  )
}

// Day timeline: project groups, one button per lane (tag, title, kind), outlined blocks on a
// dashed track, a now line, a bottom axis with the now mark; planned routines last.
export function GDay({ lanes, queue, accts, day, today, now, scale, sel, onOpen }: {
  lanes: OpsLane[]; queue: OpsQueued[]; accts?: { accounts: AccountLane[]; unplaced: HeldMission[] }; day: string; today: string; now: Date; scale: Scale; sel?: string; onOpen: (l: OpsLane) => void
}) {
  const isToday = day === today
  const nowH = parisHour(now)
  const ax = axis(lanes, isToday, nowH, scale)
  const span = ax[1] - ax[0]
  const stepH = span > 16 ? 4 : span > 8 ? 2 : 1
  const labels = Array.from({ length: ax[1] - ax[0] + 1 }, (_, i) => ax[0] + i).filter((h) => (h - ax[0]) % stepH === 0)
  const planned = isToday ? queue.filter((q) => q.next && parisDay(new Date(q.next)) === day && Date.parse(q.next) > now.getTime()) : []
  const acc = isToday && accts && accts.accounts.length ? accts : undefined
  if (!lanes.length && !planned.length && !acc) return <div className="og-empty">Nothing ran on this day.</div>
  const nowLine = isToday && <i className="og-nl" style={{ left: pct(nowH, ax) }} aria-hidden="true" />
  // State text after the now line, or before it when now sits near the right edge.
  const note = (t: string) => {
    const at = (nowH - ax[0]) / (ax[1] - ax[0])
    return <span className="og-note" style={at < 0.7 ? { left: `calc(${pct(nowH, ax)} + 8px)` } : { right: `calc(100% - ${pct(nowH, ax)} + 8px)` }}>{t}</span>
  }
  const slot = (iso: string | undefined, cls: string) => {
    if (!iso || Date.parse(iso) <= now.getTime() || parisDay(new Date(iso)) !== day) return null
    const h = parisHour(iso)
    if (h > ax[1]) return null
    return <i className={`og-b ${cls}`} style={{ left: pct(h, ax), width: `calc(${pct(Math.min(ax[1], h + 0.5), ax)} - ${pct(h, ax)})` }} title={`resets ${clock(iso)}`} />
  }
  const heldRow = (h: HeldMission, reset?: string) => (
    <div key={h.id} className="og-lr plan og-held">
      <span className="og-tag" data-tone="x">HELD</span>
      <span className="og-lt" title={`${h.title}: ${h.reason}`}><span className="t">{h.title}</span> <span className="k">held {clock(h.since)} msn</span></span>
      <span className="og-tr">{slot(reset, 'p')}{nowLine}{note(h.reason)}</span>
    </div>
  )
  return (
    <div className="og-day">
      {acc && <>
        <div className="og-gh"><b>accounts</b> {acc.accounts.length} {acc.accounts.length === 1 ? 'lane' : 'lanes'}</div>
        {acc.accounts.map((a) => (
          <Fragment key={a.name}>
            <div className="og-lr plan og-acct">
              <span className="og-tag" data-tone={a.tone}>{a.tag}</span>
              <span className="og-lt" title={accountLabel(a)}><span className="t">{accountLabel(a)}</span> <span className="k">acct</span></span>
              <span className="og-tr">
                {a.lanes.flatMap((l) => l.spans.map((sp, i) => {
                  const b = blockOf(l, sp, i === l.spans.length - 1)
                  if (!b) return null
                  const a0 = parisHour(sp.start), a1 = parisHour(sp.end) || 24
                  return <i key={`${l.id}-${i}`} className={`og-b ${b === 'w' ? 'w' : 'd'}`} style={{ left: pct(a0, ax), width: `calc(${pct(a1, ax)} - ${pct(a0, ax)})` }} title={`${l.title} ${clock(sp.start)}-${clock(sp.end)}`} />
                }))}
                {a.tag === 'OUT' && slot(a.reset, 'p')}
                {nowLine}
                {note([a.reset ? `resets ${clock(a.reset)}` : '', POLICY[a.policy] ?? a.policy, a.held.length ? `${a.held.length} held` : ''].filter(Boolean).join(' · '))}
              </span>
            </div>
            {a.held.map((h) => heldRow(h, a.reset))}
          </Fragment>
        ))}
        {acc.unplaced.map((h) => heldRow(h))}
      </>}
      {groups(lanes).map((g) => (
        <Fragment key={g.project}>
          <div className="og-gh"><b>{g.project}</b> {g.lanes.length} {g.lanes.length === 1 ? 'lane' : 'lanes'}</div>
          {g.lanes.map((l) => (
            <button key={l.id} type="button" className={`og-lr${sel === l.id ? ' on' : ''}`} onClick={() => onOpen(l)} aria-pressed={sel === undefined ? undefined : sel === l.id}>
              <Tag l={l} />
              <span className="og-lt" title={l.title}><span className="t">{l.title}</span> <span className="k">{opsKind(l)}</span></span>
              <span className="og-tr">
                {l.spans.map((sp, i) => {
                  const b = blockOf(l, sp, i === l.spans.length - 1)
                  if (!b) return null
                  const a0 = parisHour(sp.start), a1 = parisHour(sp.end) || 24
                  return <i key={i} className={`og-b ${b}`} style={{ left: pct(a0, ax), width: `calc(${pct(a1, ax)} - ${pct(a0, ax)})` }} title={`${sp.state} ${clock(sp.start)}-${clock(sp.end)}`} />
                })}
                {nowLine}
              </span>
            </button>
          ))}
        </Fragment>
      ))}
      {planned.length > 0 && <>
        <div className="og-gh"><b>planned</b> {planned.length}</div>
        {planned.map((q) => (
          <div key={q.id} className="og-lr plan">
            <span className="og-tag" data-tone="q">PLAN</span>
            <span className="og-lt" title={q.title}><span className="t">{q.title}</span> <span className="k">svc</span></span>
            <span className="og-tr">
              <i className="og-b p" style={{ left: pct(parisHour(q.next!), ax), width: `calc(${pct(parisHour(q.next!) + 0.5, ax)} - ${pct(parisHour(q.next!), ax)})` }} title={clock(q.next!)} />
              {nowLine}
            </span>
          </div>
        ))}
      </>}
      <div className="og-ax" aria-hidden="true">
        <span />
        <span className="og-tr">
          {labels.map((h, i) => <span key={h} className={`og-tick${i % 2 ? ' odd' : ''}`} style={{ left: pct(h, ax) }}>{String(h).padStart(2, '0')}:00</span>)}
          {isToday && <span className="og-nm" style={{ left: pct(nowH, ax) }}>▼</span>}
        </span>
      </div>
    </div>
  )
}
