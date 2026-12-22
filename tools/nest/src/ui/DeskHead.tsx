import { Fragment, useMemo, type ReactNode } from 'react'
import { deskTag } from '../data/deskPanes'
import { contextOf, costOf, CONTEXT_CAP, hours, laneOf, lastMove, stripOf } from '../data/deskStrip'
import { agentNeeds, registryOf, type Agent } from '../data/live'
import { usd, type OpsLane } from '../data/ops'
import { LABEL } from '../data/state'
import type { Snapshot } from '../data/useData'
import { KIND_LABEL, type WorkItem } from '../data/work'
import { ago, time } from '../format'
import { planetOf, projectOfAgent, projectOfCwd } from '../hero/model'
import { Scene } from '../motion/Effects'
import { projectPlanet, type PlanetTone } from '../motion/scenes'
import { motionOn } from '../motion/system'

// Header of the Desk detail (item_503, board D4): the project's planet, the title with its state,
// one meta line, the last move, then the activity strip of a live session.

const TONE: Record<ReturnType<typeof deskTag>['tone'], PlanetTone> = { f: 'fail', n: 'need', t: 'accent', w: 'work', q: 'quiet', i: 'quiet', d: 'done' }
const moonTone = (a: Agent): PlanetTone => (a.state === 'failed' ? 'fail' : agentNeeds(a) ? 'need' : 'work')
const kTokens = (n: number) => `${Math.round(n / 1000)}k`

export function DeskHead({ w, a, snap, agents, lanes, phone }: { w: WorkItem; a?: Agent; snap: Snapshot; agents: Agent[]; lanes: OpsLane[]; phone?: boolean }) {
  const now = snap.now
  const registry = registryOf(snap.sections.projects)
  const lane = laneOf(a, lanes)
  const { tone } = deskTag(w)

  // The registry project behind the unit: by checkout, else by its name.
  const name = projectOfCwd(a?.cwd, registry) ?? registry.find((p) => p.name === w.project || p.short === w.project)?.name ?? w.project
  const kind = planetOf(registry.find((p) => p.name === name))
  const known = new Set(registry.map((p) => p.name))
  const moons = agents.filter((x) => projectOfAgent(x, registry, known) === name).slice(0, 3).map(moonTone).join(' ')
  const working = w.state === 'working'
  const draw = useMemo(() => projectPlanet(kind, name ?? '', TONE[tone], working, moons ? (moons.split(' ') as PlanetTone[]) : []), [kind, name, tone, working, moons])

  const from = a?.started_at ?? w.since
  const start = from && Number.isFinite(Date.parse(from)) ? new Date(from) : undefined
  const cost = costOf(w.cost_usd, a, lane)
  const meta: [string, ReactNode][] = []
  const put = (k: string, v: ReactNode) => { if (v) meta.push([k, v]) }
  put('project', w.project)
  put('kind', KIND_LABEL[w.kind].toLowerCase())
  put('account', a?.account)
  put('branch', a?.branch)
  put('path', a?.cwd)
  put('started', start && `started ${time(start)}`)
  put('duration', a && start && hours((now.getTime() - start.getTime()) / 60_000))
  put('cost', cost && `${usd(cost.usd)}${cost.today ? ' today' : ''}`)

  const move = lastMove(a, now)
  const idle = move ? Math.max(0, Math.round((now.getTime() - move.getTime()) / 60_000)) : 0
  return (
    <>
      <div className="dhead">
        <div className="dplanet" aria-hidden><Scene draw={draw} still={!motionOn()} h={phone ? 56 : 92} /></div>
        <div className="dmain">
          <h2><span className="tt">{w.title}</span> <span className="dtag" data-tone={tone}>{w.state === 'needs' ? 'waits on you' : LABEL[w.state]}</span></h2>
          <div className="meta">{meta.map(([k, v], i) => <Fragment key={k}>{i > 0 && ' · '}<span className={`m-${k}`} title={k}>{v}</span></Fragment>)}</div>
        </div>
        {move && (
          <div className="dmove">
            <span>last move</span>
            <b>{time(move)}</b>
            <span>{idle < 1 ? 'just now' : `${idle < 1440 ? hours(idle) : ago(move.toISOString(), now)} ago`}</span>
          </div>
        )}
      </div>
      {a && <Strip a={a} lane={lane} now={now} />}
    </>
  )
}

function Strip({ a, lane, now }: { a: Agent; lane?: OpsLane; now: Date }) {
  const s = lane && stripOf(a, lane, now)
  const cx = contextOf(a)
  if (!s && !cx) return null
  const left = (at: number) => ({ left: `${(at * 100).toFixed(2)}%` })
  const hm = (iso: string) => time(new Date(iso))
  return (
    <div className="dstrip">
      {s && <span className="dlabel">Activity · {hours(s.minutes)}</span>}
      {s && (
        <div className="dtrack" role="img" aria-label={`Tokens per 10 minutes over the last ${hours(s.minutes)}. ${s.asks.length ? `Asked at ${s.asks.map((x) => hm(x.start)).join(', ')}.` : 'No ask.'}`}>
          <div className="dax">
            {s.bars.map((b) => <i key={b.start} className="dbar" style={{ ...left(b.at), height: `${Math.max(10, Math.round(b.h * 100))}%` }} title={`${hm(b.start)}${b.tokens === undefined ? ' working' : ` · ${kTokens(b.tokens)} tokens`}`} />)}
            {s.asks.map((x) => <i key={x.start} className="dask" style={left(x.at)} title={`asked ${hm(x.start)}`}>{x.open && <span>ask {hm(x.start)}</span>}</i>)}
            <i className="dnow"><span>now</span></i>
          </div>
        </div>
      )}
      {cx && (
        <div className="dctx" title={`${kTokens(cx.tokens)} of ${kTokens(CONTEXT_CAP)} tokens`}>
          <span className="dlabel">context</span>
          <span className="dbarx" role="progressbar" aria-label="Context used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={cx.pct}><i style={{ width: `${cx.pct}%` }} /></span>
          <b>{cx.pct}%</b>
        </div>
      )}
    </div>
  )
}
