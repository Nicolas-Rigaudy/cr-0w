import { useState, type ReactNode } from 'react'
import { ApiError } from '../data/api'
import { answerOf, inboxTag, type AnswerRow } from '../data/inbox'
import { agentSaid, dispatchOf, type Agent } from '../data/live'
import { mrsOf, type Mr } from '../data/mrs'
import { subline, type Card, type InFlight } from '../data/portfolio'
import { ago } from '../data/projectItems'
import { byUrgency, liveFor, mrNeeds, namesOfCard, planetTarget, waitingFor, type MrNeed } from '../data/projectPage'
import { workOf } from '../data/work'
import type { Snapshot } from '../data/useData'
import { useSource } from '../data/useData'
import type { Mission } from '../data/types'
import { deskOpening, Link, navigate, projectHref } from '../router'
import { Sheet, type Confirm } from '../ui/Sheet'
import { useAction } from '../data/useAction'
import { fastConfirm } from '../ui/fastConfirm'
import { Spark, Tag, type Said } from './Projects'

// The Now block of a project on the Projects board (item_222, option B): what needs the
// owner and live work side by side, then chips that open in flight, MRs and missions.
// A system group shows its members by urgency instead. One component for every theme.
const TONE: Record<string, string> = { f: 'c-f', n: 'c-n', w: 'c-w', q: 'c-q', d: 'c-d' }
const ENDED = new Set(['done', 'failed', 'cancelled'])

function Pane({ title, n, children, className = '' }: { title: string; n?: number; children: ReactNode; className?: string }) {
  return (
    <section className={`pjp ${className}`} aria-label={title}>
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

function Flight({ c, agents, now, session, busy }: { c: Card; agents: Agent[]; now: Date; session: () => void; busy: boolean }) {
  const f = c.in_flight ?? []
  if (!f.length) return <div className="psub">Nothing in flight.</div>
  const act = (x: InFlight) => {
    const a = x.session?.conversation_id ? agents.find((g) => g.session_id === x.session!.conversation_id) : undefined
    if (a) return <Link className="btn sm" href={`/desk?pid=${a.pid}`}>Open</Link>
    if (x.mr) return <Link className="btn sm" href={`/mrs?project=${encodeURIComponent(c.short || c.name)}&mr=${encodeURIComponent(x.mr.ref)}`}>MR</Link>
    if (x.session?.conversation_id) return <Link className="btn sm" href="/desk">Resume</Link>
    return <button type="button" className="btn sm" onClick={session} disabled={busy} aria-busy={busy || undefined}>{busy ? 'Opening…' : 'Session'}</button>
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

export function useActions(refresh: () => Promise<void>, setSaid: (s: Said) => void) {
  const act = useSource().actions
  const [sheet, setSheet] = useState<Confirm | null>(null)
  const ua = useAction(null, () => {})
  const repo = (project: string) => { if (!ua.pending(repoId(project))) setSheet(fastConfirm(ua, repoId(project), repoConfirm(project), `Opening a session in ${project}…`, setSaid)) }
  const repoConfirm = (project: string): Confirm => ({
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
  return { sheet, setSheet, repo, busy: (project: string) => ua.pending(repoId(project)) }
}
const repoId = (project: string) => `repo:${project}`

export function Actions({ name, repo, busy, phone }: { name: string; repo: () => void; busy: boolean; phone: boolean }) {
  const q = `project=${encodeURIComponent(name)}`
  return (
    <span className="pjact">
      {!phone && <Link className="btn sm" href={`/desk?new=session&${q}`}>New session</Link>}
      {!phone && <Link className="btn sm" href={`/desk?new=run&${q}`}>Dispatch</Link>}
      <button type="button" className="btn p sm" onClick={repo} disabled={busy} aria-busy={busy || undefined}>{busy ? 'Opening…' : 'Repo session'}</button>
    </span>
  )
}

type Chip = 'flight' | 'mrs' | 'missions'

export function Now({ c, snap, refresh, phone }: { c: Card; snap: Snapshot; refresh: () => Promise<void>; phone: boolean }) {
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
  const [chip, setChip] = useState<Chip | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const { sheet, setSheet, repo, busy } = useActions(refresh, setSaid)
  const needN = rows.length + mrN.length
  const flight = c.in_flight ?? []
  const chips: [Chip, string, number][] = [['flight', 'In flight', flight.length], ['mrs', 'MRs', mrs.length], ['missions', 'Missions', missions.length]]
  return (
    <>
      {said && <div className={`psaid${said.f ? ' c-f' : ''}`} role="status">{said.text}</div>}
      {(needN > 0 || live.length > 0) && (
        <div className={`pjnow${phone ? '' : ' pjgrid'}`}>
          {needN > 0 && <Pane title="What needs you" n={needN} className="pjneed"><Needs rows={rows} mrs={mrN} /></Pane>}
          {live.length > 0 && <Pane title="Live" n={live.length}><Live agents={live} now={now} /></Pane>}
        </div>
      )}
      <div className="pjchips" role="group" aria-label="More">
        {chips.map(([k, l, n]) => (
          <button key={k} type="button" className={`btn sm${chip === k ? ' on' : ''}`} aria-expanded={chip === k} onClick={() => setChip(chip === k ? null : k)}>
            {l} {n} {chip === k ? '▴' : '▾'}
          </button>
        ))}
      </div>
      {chip === 'flight' && <Flight c={c} agents={agents} now={now} session={() => repo(c.name)} busy={busy(c.name)} />}
      {chip === 'mrs' && <Mrs mrs={mrs} page={c.name} />}
      {chip === 'missions' && <Missions ms={missions} now={now} />}
      {sheet && <Sheet c={sheet} onClose={() => setSheet(null)} />}
    </>
  )
}

export function GroupDetail({ name, cards, snap, phone, back }: { name: string; cards: Card[]; snap: Snapshot; phone: boolean; back?: () => void }) {
  const rows = answerOf(snap)
  const agents = dispatchOf(snap.sections.dispatch).agents
  const work = workOf(snap.sections.work)
  const all = cards.flatMap(namesOfCard)
  const needs = waitingFor(rows, all)
  const mrN = mrNeeds(work, all)
  return (
    <section className="pdet pjg" aria-label={name}>
      {back && <button type="button" className="mback" onClick={back}>◀ Projects</button>}
      <div className="pdh"><h2 className="pdn">{name}</h2><span className="pchip">{cards.length} projects</span></div>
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
    </section>
  )
}
