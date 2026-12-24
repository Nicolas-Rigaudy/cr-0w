import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ganttOf, groups, HEALTH, HEALTHS, hero, portfolioOf, spark, sparkPoints, strip, subline,
  type Card, type Gantt, type Health,
} from '../data/portfolio'
import type { ScopeMode } from '../data/scope'
import { useSource, type Snapshot } from '../data/useData'
import { useKeepQuery, useQuery } from '../router'
import { Sheet } from '../ui/Sheet'
import { useMedia } from '../ui/useMedia'
import { Lanes, WorkItems } from './ProjectItems'
import { Actions, GroupDetail, Now, useActions } from './ProjectNow'
import { pageOf } from '../data/projectPage'
import { StartCard, StartToast } from './StartCard'
import { useStartItem } from './startItem'

// Projects page (item_329, board B3): every project grouped by health, worst first, and
// the selected one's lanes and work items (item_369, board B); hero and roadmap fold away. One component for every theme: the
// themes differ by tokens only.
const LAPTOP = '(min-width: 1100px)'
const ROAD = 'nest.projects.road'
const SCOPES: [ScopeMode, string][] = [['all', 'All'], ['work', 'Work'], ['perso', 'Personal']]
const LEGEND: [Health, string][] = [
  ['late', 'past target'], ['at risk', 'done trails time spent'], ['on time', 'on time'],
  ['no date', 'no target date'], ['idle', 'no commit for 14 days'],
]

export type Said = { text: string; f?: boolean }
type P = { snap: Snapshot; refresh: () => Promise<void>; scope: ScopeMode; setScope: (m: ScopeMode) => void }

export function Tag({ h }: { h: Health }) {
  return <span className={`ptag ${HEALTH[h].c}`}>{HEALTH[h].tag}</span>
}

export function Spark({ c, now }: { c: Card; now: Date }) {
  return (
    <svg className="pspark" viewBox="0 0 80 20" aria-hidden="true">
      <polyline points={sparkPoints(spark(c.work, now))} />
    </svg>
  )
}

function Seg({ scope, setScope }: { scope: ScopeMode; setScope: (m: ScopeMode) => void }) {
  return (
    <div className="seg pseg" role="group" aria-label="Scope">
      {SCOPES.map(([k, l]) => (
        <button key={k} type="button" className={scope === k ? 'on' : ''} aria-pressed={scope === k} onClick={() => setScope(k)}>{l}</button>
      ))}
    </div>
  )
}

function List({ cards, pick, onPick, now }: { cards: Card[]; pick: string | null; onPick: (n: string) => void; now: Date }) {
  return (
    <div className="plist">
      {groups(cards).map((g) => (
        <div key={g.health} className="pgrp">
          <div className="pgh">{HEALTH[g.health].group}<span className="n">{g.cards.length}</span></div>
          {g.cards.map((c) => (
            <button key={c.name} type="button" className={`prow${c.name === pick ? ' on' : ''}`} aria-current={c.name === pick || undefined} onClick={() => onPick(c.name)}>
              <Tag h={c.health.value} />
              <span className="pbody">
                <span className="pnm">{c.name}</span>
                <span className="psub">{subline(c)}</span>
              </span>
              <Spark c={c} now={now} />
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

export function Roadmap({ g }: { g: Gantt }) {
  if (!g.rows.length) return <div className="psub">No roadmap or milestone.</div>
  const pct = (v: number) => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(2)}%`
  return (
    <div className="pgantt">
      <div className="gax">
        {g.ticks.map((t) => <span key={`${t.label}${t.x}`} className="gtk" style={{ left: pct(t.x) }}>{t.label}</span>)}
      </div>
      {g.rows.map((r, i) => (
        <div key={`${r.title}${i}`} className={`grow ${r.state}`}>
          <span className="gtl">{r.title}</span>
          <span className="gtrack">
            {g.ticks.map((t) => <span key={t.x} className="ggrid" style={{ left: pct(t.x) }} />)}
            {r.state === 'current' && r.x0 !== undefined && r.x1 !== undefined && (
              <>
                <span className="gbar" style={{ left: pct(r.x0), width: pct(r.x1 - r.x0) }} />
                {r.x2 !== undefined && r.x2 > r.x1 && <span className="grest" style={{ left: pct(r.x1), width: pct(r.x2 - r.x1) }} />}
                <span className="gl" style={{ left: pct(Math.max(r.x2 ?? r.x1, r.x1)) }}>{r.label}</span>
              </>
            )}
            {r.state === 'done' && (r.x0 !== undefined && r.x2 !== undefined
              ? <><span className="gbar gdone" style={{ left: pct(r.x0), width: pct(Math.max(0.005, r.x2 - r.x0)) }} /><span className="gl gdone" style={{ left: pct(r.x2) }}>{r.label}</span></>
              : <span className="gl gdone" style={{ left: pct(Math.max(0, g.now - 0.3)) }}>{r.label}</span>)}
            {r.state === 'next' && (r.x2 !== undefined
              ? <><span className="grest" style={{ left: pct(Math.max(g.now, r.x2 - 0.08)), width: pct(Math.min(0.08, r.x2 - g.now)) }} />{r.x2 > 0.88
                ? <span className="gl gleft" style={{ left: pct(Math.max(g.now, r.x2 - 0.08)) }}>{r.label}</span>
                : <span className="gl" style={{ left: pct(r.x2) }}>{r.label}</span>}</>
              : <span className="gl gdim" style={{ left: pct(g.now) }}>{r.label}</span>)}
          </span>
        </div>
      ))}
      <span className="gnow" style={{ left: `calc(var(--gt) + (100% - var(--gt)) * ${g.now.toFixed(4)})` }} aria-hidden="true" />
      {g.target !== undefined && (
        <span className={`gtarget${g.target < g.now ? ' gpast' : ''}`} style={{ left: `calc(var(--gt) + (100% - var(--gt)) * ${g.target.toFixed(4)})` }}>
          <span>target {g.targetLabel}</span>
        </span>
      )}
    </div>
  )
}

function Detail({ c, snap, refresh, phone, start, starting, onPin, back }: {
  c: Card; snap: Snapshot; refresh: () => Promise<void>; phone: boolean; start: (p: string, r: string) => void; starting: (p: string, r: string) => boolean; onPin: () => void; back?: () => void
}) {
  const [said, setSaid] = useState<Said | null>(null)
  const { sheet, setSheet, repo, busy } = useActions(refresh, setSaid)
  const h = hero(c, snap.now)
  const side = c.nest_scope || c.scope
  const [road, setRoad] = useState(() => { try { return localStorage.getItem(ROAD) === '1' } catch { return false } })
  const flip = () => { try { localStorage.setItem(ROAD, road ? '0' : '1') } catch { /* storage off */ } setRoad(!road) }
  return (
    <section className="pdet" aria-label={c.name}>
      {back && <button type="button" className="mback" onClick={back}>◀ Projects</button>}
      <div className="pdh">
        <h2 className="pdn">{c.name}</h2>
        <button type="button" className="ptagb" onClick={onPin} aria-label={`Health ${HEALTH[c.health.value].tag}, pin`} title="Pin health">
          <Tag h={c.health.value} />
        </button>
        {side && <span className="pchip">{side === 'perso' ? 'personal' : side}</span>}
        <button type="button" className={`btn sm proadb${road ? ' on' : ''}`} aria-expanded={road} onClick={flip}>Roadmap {road ? '▴' : '▾'}</button>
        <Actions name={c.name} repo={() => repo(c.name)} busy={busy(c.name)} phone={phone} />
      </div>
      {said && <div className={`psaid${said.f ? ' c-f' : ''}`} role="status">{said.text}</div>}
      {sheet && <Sheet c={sheet} onClose={() => setSheet(null)} />}
      {road && (
        <section className="proad">
          <p className="phero">{h.name}: <em className={HEALTH[c.health.value].c}>{h.em}</em>{h.tail && ` ${h.tail}`}</p>
          <p className="pwhy">{h.why}</p>
          <h3 className="psh">Roadmap<span className="n">now line {snap.now.getDate()}/{String(snap.now.getMonth() + 1).padStart(2, '0')}</span></h3>
          <Roadmap g={ganttOf(c, snap.now)} />
        </section>
      )}
      {!phone && <Lanes c={c} />}
      <Now key={`now:${c.name}`} c={c} snap={snap} refresh={refresh} phone={phone} />
      <WorkItems key={`items:${c.name}`} c={c} snap={snap} phone={phone} start={start} busy={starting} />
    </section>
  )
}

// Health pin (item_329): the Confirm sheet has no text field, so the pin has its own.
export function PinSheet({ c, onClose, setSaid, refresh }: { c: Card; onClose: () => void; setSaid: (s: Said) => void; refresh: () => Promise<void> }) {
  const act = useSource().actions
  const id = useId()
  const [health, setHealth] = useState<Health>(c.health.value)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => { field.current?.focus() }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [busy, onClose])
  const go = (run: () => Promise<unknown>, text: string) => async () => {
    setBusy(true)
    setError('')
    try {
      await run()
      setSaid({ text })
      void refresh()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  const pinned = !!c.health.pinned_until
  const body = (
    <>
      <div className="scrim" onClick={busy ? undefined : onClose} aria-hidden="true" />
      <div className="sheet ppin" role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="grab" aria-hidden="true" />
        <h2 id={id} className="sh">Pin health of {c.name}</h2>
        <div>Overrides the computed health until the pin expires.</div>
        <div className="seg" role="radiogroup" aria-label="Health">
          {HEALTHS.map((h) => (
            <button key={h} type="button" role="radio" aria-checked={health === h} className={health === h ? 'on' : ''} onClick={() => setHealth(h)} disabled={busy}>
              {HEALTH[h].tag}
            </button>
          ))}
        </div>
        <label className="pick">Reason
          <input ref={field} className="field" value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} placeholder="no int env for 2 weeks" />
        </label>
        {pinned && <div className="sub">Pinned until {c.health.pinned_until}: {c.health.reason}</div>}
        {error && <div className="err" role="alert">{error}</div>}
        <div className="btns">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          {pinned && <button type="button" className="btn" onClick={go(() => act.unpinHealth(c.name), `unpinned ${c.name}`)} disabled={busy}>Unpin</button>}
          <button type="button" className="btn p" disabled={busy || !reason.trim()} aria-busy={busy}
            onClick={go(() => act.pinHealth(c.name, health, reason.trim()), `pinned ${c.name} ${HEALTH[health].tag}`)}>
            {busy ? 'Working…' : 'Pin'}
          </button>
        </div>
      </div>
    </>
  )
  return typeof document === 'undefined' ? body : createPortal(body, document.body)
}

export function Projects({ snap, refresh, scope, setScope }: P) {
  const laptop = useMedia(LAPTOP)
  const q = useQuery()
  const sec = snap.sections.portfolio
  const cards = portfolioOf(sec)
  const order = groups(cards).flatMap((g) => g.cards)
  const [pick, setPick] = useState<string | null>(q.get('p'))
  // A link to /projects?p=<name> while the board is open (a group member, a planet) moves the pick.
  const asked = q.get('p')
  useEffect(() => { if (asked) { setPick(asked); setShown(true) } }, [asked])
  const page = pick ? pageOf(pick, cards) : null
  const group = page?.kind === 'group' ? page : null
  const picked = group ? undefined : order.find((c) => c.name === pick) ?? (laptop ? order[0] : undefined)
  const [shown, setShown] = useState(!!q.get('p'))
  useKeepQuery({ p: pick })
  const { card, toast, said: startSaid, start, busy: starting } = useStartItem(refresh)
  const [pin, setPin] = useState<Card | null>(null)
  const [pinSaid, setPinSaid] = useState<Said | null>(null)
  const said = pinSaid ?? startSaid
  const head = (
    <div className="phead">
      <h1>Projects</h1>
      {laptop && <Seg scope={scope} setScope={setScope} />}
      {/* Phone: the worst group only, as board B3 phone. */}
      <span className="pstrip">{laptop ? strip(cards) : strip(cards).split(', ')[0]}</span>
    </div>
  )
  if (sec?.off) return <div className="desk projects">{head}<div className="empty">The portfolio section is off.</div></div>
  const stale = sec?.stale && <div className="empty c-f">Projects did not refresh{sec.error ? `: ${sec.error}` : ''}</div>
  const saidLine = said && <div className={`psaid${said.f ? ' c-f' : ''}`} role="status">{said.text}</div>
  const sheets = <>
    {card && <StartCard {...card} now={snap.now} />}
    {toast && <StartToast {...toast} />}
    {pin && <PinSheet c={pin} onClose={() => setPin(null)} setSaid={setPinSaid} refresh={refresh} />}
  </>
  const choose = (n: string) => { setPick(n); setShown(true) }
  const empty = !cards.length && <div className="empty">No project in this scope.</div>
  if (!laptop) {
    return (
      <div className="desk projects p-ph">
        {shown && group
          ? <GroupDetail name={group.name} cards={group.cards} snap={snap} phone back={() => { setShown(false); setPick(null) }} />
          : shown && picked
          ? <Detail c={picked} snap={snap} refresh={refresh} phone start={start} starting={starting} onPin={() => setPin(picked)} back={() => { setShown(false); setPick(null) }} />
          : <>{head}<Seg scope={scope} setScope={setScope} />{stale}{saidLine}{empty}<List cards={cards} pick={pick} onPick={choose} now={snap.now} /></>}
        {shown && saidLine}
        {sheets}
      </div>
    )
  }
  return (
    <div className="desk projects p-lp">
      {head}
      {stale}
      {saidLine}
      <div className="pgrid">
        <section className="ppane pleft" aria-label="Projects">
          <div className="pph"><h2>Projects<span className="n">{cards.length}</span></h2><span className="pord">Worst health first</span></div>
          {empty}
          <List cards={cards} pick={picked?.name ?? null} onPick={choose} now={snap.now} />
        </section>
        <div className="ppane pright">
          {group
            ? <GroupDetail name={group.name} cards={group.cards} snap={snap} phone={false} />
            : picked ? <Detail c={picked} snap={snap} refresh={refresh} phone={false} start={start} starting={starting} onPin={() => setPin(picked)} /> : <div className="empty">Pick a project.</div>}
        </div>
      </div>
      <div className="plegend">
        {LEGEND.map(([h, t]) => <span key={h}><Tag h={h} />{t}</span>)}
      </div>
      {sheets}
    </div>
  )
}
