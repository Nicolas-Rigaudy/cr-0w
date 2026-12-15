// Supervisor card on the Desk (item_416): the owner's live droid reacting to the supervisor's
// state, a plain status line next to it, the live children, the fix log and a chat button.
// Three layouts for the owner's pick (AC1): A strip, B side card, C dock.
import { useState } from 'react'
import { RailHead } from '../hero/RailHead'
import { liveChildren, supervisorStatus, type SupervisorView } from '../data/supervisorCard'
import { SUPERVISOR_NAME } from './FrontDesk'
import './SupervisorCard.css'

export type SupLayout = 'A' | 'B' | 'C'

const TONE = { idle: 'c-d', supervising: 'c-w', waiting: 'c-n', failed: 'c-f', limit: 'c-f' } as const
const KID_TONE = { working: 'c-w', needs: 'c-n', idle: 'c-d', failed: 'c-f', done: 'c-d' } as const

function Kids({ v, max }: { v: SupervisorView; max?: number }) {
  const kids = liveChildren(v)
  if (!kids.length) return <div className="sup-empty dim">No live children.</div>
  const shown = max ? kids.slice(0, max) : kids
  return (
    <ul className="sup-kids" aria-label="Live children">
      {shown.map((k) => (
        <li key={k.id}><button type="button" className="sup-kid">
          <i className={`dot ${KID_TONE[k.state]}`} aria-hidden="true" />
          <b>{k.title}</b><span className="dim">{k.project} · {k.kind}</span>
        </button></li>
      ))}
      {max && kids.length > max && <li className="dim sm">+{kids.length - max} more</li>}
    </ul>
  )
}

function Fixes({ v }: { v: SupervisorView }) {
  if (!v.fixes.length) return <div className="sup-empty dim">No fixes yet.</div>
  return (
    <ol className="sup-fixes" aria-label="Fix log">
      {v.fixes.map((f, i) => <li key={i}><span className="ts">{f.at}</span><span className="f1">{f.text}</span>{f.child && <span className="dim">{f.child}</span>}</li>)}
    </ol>
  )
}

export function SupervisorCard({ v, layout, chat, opened = false }: { v: SupervisorView; layout: SupLayout; chat?: () => void; opened?: boolean }) {
  const s = supervisorStatus(v)
  const [tab, setTab] = useState<'kids' | 'fixes'>('kids')
  const [open, setOpen] = useState(opened)
  const head = <div className="sup-head"><RailHead mood={s.mood} working={s.state === 'supervising'} asks={v.ownerAsks} /></div>
  const line = (
    <div className="sup-line">
      <b className="sup-name">{SUPERVISOR_NAME}</b>
      <span className={`sup-st ${TONE[s.state]}`}>{s.line}</span>
    </div>
  )
  const chatBtn = <button type="button" className="btn sm p" onClick={chat}>Chat</button>
  if (layout === 'A') {
    return (
      <section className={`sup sup-a s-${s.state}`} aria-label="Supervisor">
        {head}
        <div className="sup-main">{line}<Kids v={v} max={4} /></div>
        <div className="sup-acts">{chatBtn}<button type="button" className="btn sm" onClick={() => setOpen((x) => !x)}>Fix log · {v.fixes.length}</button></div>
        {open && <div className="sup-pop"><Fixes v={v} /></div>}
      </section>
    )
  }
  if (layout === 'B') {
    return (
      <section className={`sup sup-b deck s-${s.state}`} aria-label="Supervisor">
        <div className="dt"><span>Supervisor</span></div>
        <div className="sup-top">{head}<div className="sup-main">{line}{chatBtn}</div></div>
        <div className="mtabs" role="tablist" aria-label="Supervisor">
          <button type="button" role="tab" aria-selected={tab === 'kids'} className={`mtab${tab === 'kids' ? ' on' : ''}`} onClick={() => setTab('kids')}>Children · {liveChildren(v).length}</button>
          <button type="button" role="tab" aria-selected={tab === 'fixes'} className={`mtab${tab === 'fixes' ? ' on' : ''}`} onClick={() => setTab('fixes')}>Fix log · {v.fixes.length}</button>
        </div>
        <div className="sup-body">{tab === 'kids' ? <Kids v={v} /> : <Fixes v={v} />}</div>
      </section>
    )
  }
  return (
    <section className={`sup sup-c s-${s.state}${open ? ' open' : ''}`} aria-label="Supervisor">
      <button type="button" className="sup-dock" aria-expanded={open} onClick={() => setOpen((x) => !x)}>{head}{line}</button>
      {open && (
        <div className="sup-body">
          <div className="lbl"><span>Children</span></div><Kids v={v} />
          <div className="lbl"><span>Fix log</span></div><Fixes v={v} />
          <div className="btnrow">{chatBtn}</div>
        </div>
      )}
    </section>
  )
}
