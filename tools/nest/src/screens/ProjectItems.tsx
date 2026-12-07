import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { dispatchOf } from '../data/live'
import type { Card } from '../data/portfolio'
import {
  active, ago, apply, counts, DEFAULTS, FOCUS, grouped, GROUPS, itemsOf, loadFilters, requestTitle, SORTS, statusesOf, statusTag,
  type Filters, type Item,
} from '../data/projectItems'
import { shortRef } from '../data/ready'
import type { Snapshot } from '../data/useData'
import { useDraft } from '../ui/draft'

// Projects board work items (item_369, board B): every open Logics item of the picked project,
// filters in a side panel that collapses (laptop) or a bottom sheet (phone), grouped by lane.
const FK = 'nest.projects.filters'
const SK = 'nest.projects.side'
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage off */ } }

function useFilters(): [Filters, (f: Filters) => void] {
  const [f, setF] = useState<Filters>(() => loadFilters(read(FK)))
  return [f, (v: Filters) => { write(FK, JSON.stringify(v)); setF(v) }]
}

type N = ReturnType<typeof counts>
type Ctl = { f: Filters; set: (f: Filters) => void; n: N; statuses: string[] }

const SORT_LINE: Record<Filters['sort'], string> = { rank: 'Default: ready ranking first', updated: 'Last updated first', progress: 'Most done first' }

// One option list per filter: the side panel draws rows, the sheet draws chips.
function options({ f, set, n, statuses }: Ctl) {
  const flip = (s: string) => set({ ...f, hide: f.hide.includes(s) ? f.hide.filter((x) => x !== s) : [...f.hide, s] })
  return [
    { key: 'focus', label: 'Focus', multi: false, opts: FOCUS.map(([k, l]) => ({ k, l, n: n.focus[k], on: f.focus === k, go: () => set({ ...f, focus: k }) })) },
    {
      key: 'kind', label: 'Type', multi: false, opts: [
        { k: 'all', l: 'All', n: n.all, on: f.kind === 'all', go: () => set({ ...f, kind: 'all' }) },
        { k: 'backlog', l: 'Backlog', n: n.kind.backlog, on: f.kind === 'backlog', go: () => set({ ...f, kind: 'backlog' }) },
        { k: 'task', l: 'Task', n: n.kind.task, on: f.kind === 'task', go: () => set({ ...f, kind: 'task' }) },
      ],
    },
    { key: 'status', label: 'Status', multi: true, opts: statuses.map((s) => ({ k: s, l: s, n: n.status[s] ?? 0, on: !f.hide.includes(s), go: () => flip(s) })) },
    { key: 'sort', label: 'Sort', multi: false, opts: SORTS.map(([k, l]) => ({ k, l, n: undefined as number | undefined, on: f.sort === k, go: () => set({ ...f, sort: k }) })) },
    { key: 'group', label: 'Group', multi: false, opts: GROUPS.map(([k, l]) => ({ k, l, n: undefined as number | undefined, on: f.group === k, go: () => set({ ...f, group: k }) })) },
  ]
}

function Search({ q, setQ }: { q: string; setQ: (s: string) => void }) {
  return (
    <span className="psearch">
      <input className="field" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles" aria-label="Search titles" />
      {q && <button type="button" className="btn sm" onClick={() => setQ('')} aria-label="Clear search">Clear</button>}
    </span>
  )
}

function Side({ ctl, q, setQ, fold }: { ctl: Ctl; q: string; setQ: (s: string) => void; fold: () => void }) {
  return (
    <aside className="pside" aria-label="Filters">
      <div className="pfh"><span className="pfl">Filters</span><button type="button" className="btn sm" onClick={fold} aria-label="Hide filters">◀ Hide</button></div>
      <Search q={q} setQ={setQ} />
      {options(ctl).map((g) => (
        <div key={g.key} className="pfg" role="group" aria-label={g.label}>
          <div className="pfl">{g.label}</div>
          {g.opts.map((o) => (
            <button key={o.k} type="button" className={`pfo${o.on ? ' on' : ''}`} aria-pressed={o.on} onClick={o.go}>
              <span>{g.multi ? (o.on ? '☑ ' : '☐ ') : ''}{o.l}</span>{o.n !== undefined && <span className="n">{o.n}</span>}
            </button>
          ))}
        </div>
      ))}
      {active(ctl.f) > 0 && <button type="button" className="btn sm" onClick={() => ctl.set({ ...DEFAULTS, sort: ctl.f.sort, group: ctl.f.group })}>Reset filters</button>}
    </aside>
  )
}

function FilterSheet({ ctl, shown, onClose }: { ctl: Ctl; shown: number; onClose: () => void }) {
  const id = useId()
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [onClose])
  const body = (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div className="sheet pfsheet" role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="grab" aria-hidden="true" />
        <h2 id={id} className="sh">Filters</h2>
        {options(ctl).map((g) => (
          <div key={g.key} className="pfg" role="group" aria-label={g.label}>
            <div className="pfl">{g.label}</div>
            <div className="pchips">
              {g.opts.map((o) => (
                <button key={o.k} type="button" className={`pfc${o.on ? ' on' : ''}`} aria-pressed={o.on} onClick={o.go}>
                  {o.l}{o.n !== undefined && <span className="n">{o.n}</span>}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="btns">
          <button type="button" className="btn" onClick={() => ctl.set(DEFAULTS)}>Reset</button>
          <button type="button" className="btn p" onClick={onClose}>Show {shown} item{shown === 1 ? '' : 's'}</button>
        </div>
      </div>
    </>
  )
  return typeof document === 'undefined' ? body : createPortal(body, document.body)
}

type Busy = (p: string, r: string) => boolean
function Row({ i, n, c, now, phone, start, busy }: { i: Item; n: number; c: Card; now: Date; phone: boolean; start: (p: string, r: string) => void; busy?: Busy }) {
  const wait = !!busy?.(c.name, i.ref)
  const [st, sc] = statusTag(i.status)
  const meta = [shortRef(i.ref), requestTitle(c, i.request), i.lane && `lane ${i.lane}`, i.updated && `updated ${ago(i.updated, now)}`].filter(Boolean).join(' · ')
  // Running: open its session. In progress with no session: continue it (same start flow).
  const act = i.running
    ? i.pid
      ? <a className="btn sm" href={`/desk?pid=${i.pid}`} aria-label={`Open the session on ${shortRef(i.ref)}`}>Open</a>
      : <span className="ptag c-w prun">RUNNING</span>
    : i.status === 'Ready' || i.status === 'In progress'
      ? <button type="button" className="btn p sm" onClick={() => start(c.name, i.ref)} disabled={wait} aria-busy={wait || undefined}
        aria-label={`${i.status === 'Ready' ? 'Start' : 'Continue'} ${shortRef(i.ref)} ${i.title}`}>{wait ? 'Starting…' : i.status === 'Ready' ? 'Start' : 'Continue'}</button>
      : <span />
  const body = (
    <span className="pbody">
      <span className="pnm" title={i.title}>{i.title}</span>
      <span className="psub">{meta}</span>
    </span>
  )
  if (phone) {
    return (
      <li className="pirow">
        <span className="pi">{n}</span>
        <span className="pimain">
          <span className="pitags">
            <span className={`ptag ${sc}`}>{st}</span>
            {i.kind === 'task' && <span className="ptag c-o">TASK</span>}
            <span className="ppc">{i.progress}%</span>
          </span>
          {body}
        </span>
        {act}
      </li>
    )
  }
  return (
    <li className="pirow">
      <span className="pi">{n}</span>
      <span className="ptag c-o">{i.kind === 'task' ? 'TASK' : 'ITEM'}</span>
      <span className={`ptag ${sc}`}>{st}</span>
      {body}
      <span className="pprog">
        <span className="pbar" aria-hidden="true"><i style={{ width: `${i.progress}%` }} /></span>
        <span className="ppc">{i.progress}% done</span>
      </span>
      {act}
    </li>
  )
}

export function Lanes({ c }: { c: Card }) {
  const lanes = (['now', 'next', 'later'] as const).map((k) => [k, c.lanes?.[k] ?? []] as const)
  if (!lanes.some(([, l]) => l.length)) return null
  return (
    <div className="planes">
      {lanes.map(([k, l]) => (
        <div key={k} className="plane">
          <div className="pfl">{k}</div>
          {l.length === 0 && <div className="psub">Nothing here.</div>}
          {l.slice(0, 2).map((r) => <div key={r.ref} className="psub" title={r.title}>{r.title}{r.items !== undefined && ` · ${r.items} open`}</div>)}
        </div>
      ))}
    </div>
  )
}

export function WorkItems({ c, snap, phone, start, busy }: { c: Card; snap: Snapshot; phone: boolean; start: (p: string, r: string) => void; busy?: Busy }) {
  const [f, set] = useFilters()
  const [q, setQ] = useDraft(`projects.q.${c.name}`)
  const [folded, setFolded] = useState(() => read(SK) === '1')
  const [sheet, setSheet] = useState(false)
  const fold = (v: boolean) => { write(SK, v ? '1' : '0'); setFolded(v) }
  const items = itemsOf(c, dispatchOf(snap.sections.dispatch).agents)
  const n = counts(items, snap.now)
  const ctl: Ctl = { f, set, n, statuses: statusesOf(items) }
  const shown = apply(items, f, q, snap.now)
  const groups = grouped(shown, f.group, c)
  const k = active(f)
  const filtersBtn = (
    <button type="button" className="btn sm pfbtn" onClick={() => (phone ? setSheet(true) : fold(false))} aria-label={`Filters${k ? `, ${k} set` : ''}`}>
      Filters{k > 0 && <span className="cnt">{k}</span>}
    </button>
  )
  let at = 0
  const list = (
    <div className="pitems">
      {shown.length === 0 && <div className="empty">{items.length ? 'No item matches these filters.' : 'No open item.'}</div>}
      {groups.map((g) => (
        <section key={g.key} className="pig" aria-label={g.label || 'Items'}>
          {g.label && <h4 className="pgh2">{g.label}<span className="n">{g.items.length}</span>{g.note && <span className="prq">{g.note}</span>}</h4>}
          <ol>{g.items.map((i) => <Row key={i.ref} i={i} n={++at} c={c} now={snap.now} phone={phone} start={start} busy={busy} />)}</ol>
        </section>
      ))}
    </div>
  )
  const head = (
    <div className="pwh">
      <h3 className="psh">Work items<span className="n">{n.all} open · {n.ready} ready</span></h3>
      {!phone && folded && filtersBtn}
      {!phone && <span className="pord">{shown.length === n.all ? SORT_LINE[f.sort] : `${shown.length} shown · ${SORT_LINE[f.sort].replace('Default: ', '')}`}</span>}
    </div>
  )
  if (phone) {
    return (
      <section className="pwork">
        {head}
        <div className="pfbar"><Search q={q} setQ={setQ} />{filtersBtn}</div>
        <div className="pord">{k || q ? `${shown.length} of ${n.all} items` : 'All open items'}, by {f.sort}</div>
        {list}
        {sheet && <FilterSheet ctl={ctl} shown={shown.length} onClose={() => setSheet(false)} />}
      </section>
    )
  }
  return (
    <section className="pwork">
      {head}
      <div className={`pwbody${folded ? ' folded' : ''}`}>
        {!folded && <Side ctl={ctl} q={q} setQ={setQ} fold={() => fold(true)} />}
        {list}
      </div>
    </section>
  )
}
