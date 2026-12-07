import { useState, type ReactNode } from 'react'
import { ApiError } from '../data/api'
import { answerOf, inboxTag, type AnswerRow } from '../data/inbox'
import { agentSaid, dispatchOf, type Agent } from '../data/live'
import { mrsOf, type Mr } from '../data/mrs'
import { ganttOf, HEALTH, hero, portfolioOf, subline, type Card, type InFlight } from '../data/portfolio'
import { ago, itemsOf, requestTitle } from '../data/projectItems'
import { byUrgency, liveFor, mrNeeds, namesOfCard, pageOf, planetTarget, readouts, waitingFor, type MrNeed } from '../data/projectPage'
import { workOf } from '../data/work'
import { shortRef } from '../data/ready'
import type { Snapshot } from '../data/useData'
import { useSource } from '../data/useData'
import type { Mission } from '../data/types'
import { deskOpening, Link, navigate, projectHref } from '../router'
import { Sheet, type Confirm } from '../ui/Sheet'
import { useMedia } from '../ui/useMedia'
import { Lanes } from './ProjectItems'
import { PinSheet, Roadmap, Spark, Tag, type Said } from './Projects'
import { useStartItem } from './startItem'

// Project page (item_222, board S1): one project's needs, live work, road and ready items,
// or a system group's members by urgency. One component for every theme.
const LAPTOP = '(min-width: 1100px)'
const TONE: Record<string, string> = { f: 'c-f', n: 'c-n', w: 'c-w', q: 'c-q', d: 'c-d' }
const ENDED = new Set(['done', 'failed', 'cancelled'])

type P = { snap: Snapshot; refresh: () => Promise<void>; name: string }

const Back = () => <Link className="mback" href="/projects">‹ Projects</Link>

function Pane({ title, n, children, className = '' }: { title: string; n?: number; children: ReactNode; className?: string }) {
  return (
    <section className={`ppane pjp ${className}`} aria-label={title}>
      <h2 className="psh">{title}{n !== undefined && <span className="n">{n}</span>}</h2>
      {children}
    </section>
  )
}

const rowText = (r: AnswerRow) => (r.kind === 'ask' ? r.item.ask : r.kind === 'prompt' ? r.item.title : '')

function Needs({ rows, mrs, project }: { rows: AnswerRow[]; mrs: MrNeed[]; project?: boolean }) {
  return (
    <ol className="pjrows">
      {mrs.map(({ item: w, ref }) => (
        <li key={w.id} className="pjrow">
          <span className="ptag c-n">MR</span>
          <span className="pbody">
            <span className="pnm" title={w.title}>{w.title}</span>
            <span className="psub">{[project && w.project, w.why].filter(Boolean).join(' · ')}</span>
          </span>
          <Link className="btn p sm" href={`/mrs?project=${encodeURIComponent(w.project)}&mr=${encodeURIComponent(ref)}`}>Review</Link>
        </li>
      ))}
      {rows.map((r) => {
        const t = inboxTag(r)
        return (
          <li key={r.key} className="pjrow">
            <span className={`ptag ${TONE[t.tone] ?? 'c-o'}`}>{t.tag}</span>
            <span className="pbody">
              <span className="pnm" title={rowText(r)}>{rowText(r)}</span>
              {project && r.kind !== 'mail' && <span className="psub">{r.item.project}</span>}
            </span>
            <Link className="btn p sm" href={`/inbox?item=${encodeURIComponent(r.key)}`}>Answer</Link>
          </li>
        )
      })}
    </ol>
  )
}

function Live({ agents, now }: { agents: Agent[]; now: Date }) {
  return (
    <ol className="pjrows">
      {agents.map((a) => (
        <li key={a.pid} className="pjrow">
          <span className={`ptag ${a.state === 'working' ? 'c-w' : 'c-n'}`}>{a.kind === 'run' ? 'RUN' : 'LIVE'}</span>
          <span className="pbody">
            <span className="pnm">{a.title || a.label || a.project}</span>
            <span className="psub">{[agentSaid(a), a.account, a.started_at && `started ${ago(a.started_at, now)}`].filter(Boolean).join(' · ')}</span>
          </span>
          <Link className="btn sm" href={`/desk?pid=${a.pid}`}>Open</Link>
        </li>
      ))}
    </ol>
  )
}

function Mrs({ mrs, page }: { mrs: Mr[]; page: string }) {
  if (!mrs.length) return <div className="psub">No open MR.</div>
  const CI: Record<string, [string, string]> = { passed: ['CI OK', 'c-d'], failed: ['CI FAIL', 'c-f'], running: ['CI RUN', 'c-w'], none: ['NO CI', 'c-o'] }
  return (
    <ol className="pjrows">
      {mrs.map((m) => {
        const [tag, c] = CI[m.pipeline] ?? CI.none
        return (
          <li key={`${m.project}${m.ref}`} className="pjrow">
            <span className={`ptag ${c}`}>{tag}</span>
            <span className="pbody">
              <span className="pnm" title={m.title}>{m.ref} {m.title}</span>
              <span className="psub">{[m.role === 'REVIEWER' ? 'to review' : 'mine', m.draft && 'draft', m.threads_open ? `${m.threads_open} threads` : ''].filter(Boolean).join(' · ')}</span>
            </span>
            <Link className="btn sm" href={`/mrs?project=${encodeURIComponent(m.project || page)}&mr=${encodeURIComponent(m.ref)}`}>Open</Link>
          </li>
        )
      })}
    </ol>
  )
}

function Missions({ ms, now }: { ms: Mission[]; now: Date }) {
  if (!ms.length) return <div className="psub">No mission.</div>
  return (
    <ol className="pjrows">
      {ms.map((m) => (
        <li key={m.id} className="pjrow">
          <span className={`ptag ${m.state === 'waiting' || m.state === 'review' ? 'c-n' : m.state === 'failed' ? 'c-f' : ENDED.has(m.state) ? 'c-s' : 'c-w'}`}>{m.state.toUpperCase()}</span>
          <span className="pbody">
            <span className="pnm" title={m.goal}>{m.goal}</span>
            <span className="psub">{[m.kind, m.runs.length ? `${m.runs.length} run${m.runs.length === 1 ? '' : 's'}` : '', ago(m.updated, now)].filter(Boolean).join(' · ')}</span>
          </span>
          <Link className="btn sm" href={`/desk/m/${encodeURIComponent(m.id)}`}>Open</Link>
        </li>
      ))}
    </ol>
  )
}

function Start({ c, agents, start }: { c: Card; agents: Agent[]; start: (p: string, r: string) => void }) {
  const running = new Set(itemsOf(c, agents).filter((i) => i.running).map((i) => i.ref))
  const ready = c.ready ?? []
  if (!ready.length) return <div className="psub">Nothing ready.</div>
  return (
    <ol className="pjrows pstart">
      {ready.map((r, i) => (
        <li key={r.ref} className={`pjrow psrow${i === 0 ? ' next' : ''}`}>
          <span className="pi">{i + 1}</span>
          {i === 0 && <span className="ptag c-d">NEXT</span>}
          <span className="pbody">
            <span className="pnm" title={r.title}>{r.title}</span>
            <span className="psub">{[shortRef(r.ref), requestTitle(c, r.request), r.progress && `${r.progress}% done`].filter(Boolean).join(' · ')}</span>
          </span>
          {running.has(r.ref)
            ? <span className="ptag c-w">RUNNING</span>
            : <button type="button" className={`btn sm${i === 0 ? ' p' : ''}`} onClick={() => start(c.name, r.ref)} aria-label={`Start ${shortRef(r.ref)} ${r.title}`}>Start</button>}
        </li>
      ))}
    </ol>
  )
}

function Flight({ c, agents, now, session }: { c: Card; agents: Agent[]; now: Date; session: () => void }) {
  const f = c.in_flight ?? []
  if (!f.length) return <div className="psub">Nothing in flight.</div>
  const act = (x: InFlight) => {
    const a = x.session?.conversation_id ? agents.find((g) => g.session_id === x.session!.conversation_id) : undefined
    if (a) return <Link className="btn sm" href={`/desk?pid=${a.pid}`}>Open</Link>
    if (x.mr) return <Link className="btn sm" href={`/mrs?project=${encodeURIComponent(c.short || c.name)}&mr=${encodeURIComponent(x.mr.ref)}`}>MR</Link>
    if (x.session?.conversation_id) return <Link className="btn sm" href="/desk">Resume</Link>
    return <button type="button" className="btn sm" onClick={session}>Session</button>
  }
  return (
    <ol className="pjrows">
      {f.map((x, i) => (
        <li key={`${x.branch}${i}`} className="pjrow">
          <span className="ptag c-w">WIP</span>
          <span className="pbody">
            <span className="pnm" title={x.summary || x.branch}>{x.summary || x.branch || 'work in progress'}</span>
            <span className="psub">{[x.ticket, x.branch, x.mr?.ref, x.active_at && ago(x.active_at, now)].filter(Boolean).join(' · ')}</span>
          </span>
          {act(x)}
        </li>
      ))}
    </ol>
  )
}

function useActions(refresh: () => Promise<void>, setSaid: (s: Said) => void) {
  const act = useSource().actions
  const [sheet, setSheet] = useState<Confirm | null>(null)
  const repo = (project: string) => setSheet({
    title: `Session in ${project}`, lead: 'Opens a session in the repo of this project.', target: [['Project', project]],
    note: 'Nothing runs until you write in the session.', ok: 'Open session', pick: {},
    run: async (account) => {
      try {
        const r = await act.start({ project, account })
        setSaid({ text: r.message || `session in ${project}`, f: !r.ok })
        if (r.ok && r.tmux) navigate(deskOpening(r.tmux))
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) void refresh()
        throw e
      }
      void refresh()
    },
  })
  return { sheet, setSheet, repo }
}

function Actions({ name, repo, phone }: { name: string; repo: () => void; phone: boolean }) {
  const q = `project=${encodeURIComponent(name)}`
  return (
    <span className="pjact">
      {!phone && <Link className="btn sm" href={`/desk?new=session&${q}`}>New session</Link>}
      {!phone && <Link className="btn sm" href={`/desk?new=run&${q}`}>Dispatch</Link>}
      <button type="button" className="btn p sm" onClick={repo}>Repo session</button>
    </span>
  )
}

function ProjectPage({ c, snap, refresh, phone }: { c: Card; snap: Snapshot; refresh: () => Promise<void>; phone: boolean }) {
  const now = snap.now
  const names = namesOfCard(c)
  const rows = waitingFor(answerOf(snap), names)
  const agents = dispatchOf(snap.sections.dispatch).agents
  const work = workOf(snap.sections.work)
  const live = liveFor(agents, names, work)
  const mrN = mrNeeds(work, names)
  const all = mrsOf(snap.sections.mrs, now)
  const mrs = [...all.review, ...all.mine].filter((m) => names.includes(m.project) || names.includes(m.name))
  const missions = snap.missions.filter((m) => names.includes(m.project) && !ENDED.has(m.state))
  const { sheet: startSheet, setSheet: setStartSheet, said: startSaid, start } = useStartItem(refresh)
  const [said, setSaid] = useState<Said | null>(null)
  const [pin, setPin] = useState(false)
  const { sheet, setSheet, repo } = useActions(refresh, setSaid)
  const h = hero(c, now)
  const side = c.nest_scope || c.scope
  const shown = said ?? startSaid
  const open = () => repo(c.name)
  const head = (
    <div className="pjhead">
      {!phone && <Back />}
      <h1 className="pdn">{c.name}</h1>
      <button type="button" className="ptagb" onClick={() => setPin(true)} aria-label={`Health ${HEALTH[c.health.value].tag}, pin`} title="Pin health">
        <Tag h={c.health.value} />
      </button>
      {side && <span className="pchip">{side === 'perso' ? 'personal' : side}</span>}
      {!phone && <Actions name={c.name} repo={open} phone={phone} />}
    </div>
  )
  const heroP = <><p className="phero">{h.name}: <em className={HEALTH[c.health.value].c}>{h.em}</em>{h.tail && ` ${h.tail}`}</p><p className="pwhy">{h.why}</p></>
  const reads = (
    <div className="pjread">
      {readouts(c, now).map((r) => (
        <div key={r.label} className="pjcell">
          <span className="pjl">{r.label}</span>
          <span className="pjv num">{r.value}{r.sub && <span className="pjs">{r.sub}</span>}{r.label === 'commits' && <Spark c={c} now={now} />}</span>
        </div>
      ))}
    </div>
  )
  const needN = rows.length + mrN.length
  const needs = needN > 0 && <Pane title="What needs you" n={needN} className="pjneed"><Needs rows={rows} mrs={mrN} /></Pane>
  const liveP = live.length > 0 && <Pane title="Live" n={live.length}><Live agents={live} now={now} /></Pane>
  const road = <Pane title="Where it is going" className="pjroad"><Roadmap g={ganttOf(c, now)} /></Pane>
  const startP = <Pane title="What you can start" n={c.ready?.length ?? 0}><Start c={c} agents={agents} start={start} /></Pane>
  const flight = <Pane title="In flight" n={c.in_flight?.length ?? 0}><Flight c={c} agents={agents} now={now} session={open} /></Pane>
  const mrP = <Pane title="MRs" n={mrs.length}><Mrs mrs={mrs} page={c.name} /></Pane>
  const misP = <Pane title="Missions" n={missions.length}><Missions ms={missions} now={now} /></Pane>
  const saidLine = shown && <div className={`psaid${shown.f ? ' c-f' : ''}`} role="status">{shown.text}</div>
  const sheets = <>
    {startSheet && <Sheet c={startSheet} onClose={() => setStartSheet(null)} />}
    {sheet && <Sheet c={sheet} onClose={() => setSheet(null)} />}
    {pin && <PinSheet c={c} onClose={() => setPin(false)} setSaid={setSaid} refresh={refresh} />}
  </>
  if (phone) {
    return (
      <div className="desk projects pj p-ph">
        <div className="pjtop"><Back /><Actions name={c.name} repo={open} phone /></div>
        {head}{heroP}{saidLine}{needs}{liveP}{startP}{road}{flight}{mrP}{misP}
        {sheets}
      </div>
    )
  }
  return (
    <div className="desk projects pj p-lp">
      {head}{heroP}{saidLine}{reads}
      {(needs || liveP) && <div className="pjgrid">{needs}{liveP}</div>}
      {road}
      <div className="pjgrid">{startP}{flight}</div>
      <div className="pjgrid">{mrP}{misP}</div>
      <Pane title="Lanes"><Lanes c={c} /></Pane>
      {sheets}
    </div>
  )
}

function GroupPage({ name, cards, snap, phone }: { name: string; cards: Card[]; snap: Snapshot; phone: boolean }) {
  const rows = answerOf(snap)
  const agents = dispatchOf(snap.sections.dispatch).agents
  const work = workOf(snap.sections.work)
  const all = cards.flatMap(namesOfCard)
  const needs = waitingFor(rows, all)
  const mrN = mrNeeds(work, all)
  return (
    <div className={`desk projects pj pjg ${phone ? 'p-ph' : 'p-lp'}`}>
      <div className="pjhead"><Back /><h1 className="pdn">{name}</h1><span className="pchip">{cards.length} projects</span></div>
      {needs.length + mrN.length > 0 && <Pane title="What needs you" n={needs.length + mrN.length} className="pjneed"><Needs rows={needs} mrs={mrN} project /></Pane>}
      <Pane title="Projects" n={cards.length}>
        <ol className="pjrows">
          {byUrgency(cards, rows).map((c) => {
            const n = namesOfCard(c)
            const w = waitingFor(rows, n).length + mrNeeds(work, n).length
            const live = liveFor(agents, n, work).length
            const go = planetTarget(c.name, n, rows, agents, work)
            return (
              <li key={c.name} className="pjrow pjmem">
                <Tag h={c.health.value} />
                <span className="pbody">
                  <Link className="pnm" href={projectHref(c.name)}>{c.name}</Link>
                  <span className="psub">{[subline(c), w && `${w} waiting`, live && `${live} live`].filter(Boolean).join(' · ')}</span>
                </span>
                {!phone && <Spark c={c} now={snap.now} />}
                <Link className={`btn sm${go.startsWith('/inbox') ? ' p' : ''}`} href={go}>{go.startsWith('/inbox') ? 'Answer' : 'Open'}</Link>
              </li>
            )
          })}
        </ol>
      </Pane>
    </div>
  )
}

export function Project({ snap, refresh, name }: P) {
  const phone = !useMedia(LAPTOP)
  const sec = snap.sections.portfolio
  const page = pageOf(name, portfolioOf(sec))
  if (page.kind === 'project') return <ProjectPage key={name} c={page.card} snap={snap} refresh={refresh} phone={phone} />
  if (page.kind === 'group') return <GroupPage key={name} name={name} cards={page.cards} snap={snap} phone={phone} />
  return (
    <div className="desk projects pj">
      <div className="pjhead"><Back /><h1 className="pdn">{name}</h1></div>
      <div className="empty">{sec?.off ? 'The portfolio section is off.' : sec ? `No project or group named ${name}.` : 'Loading projects…'}</div>
    </div>
  )
}
