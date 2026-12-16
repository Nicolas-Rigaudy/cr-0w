// Supervisor on the Desk (item_416, owner pick A): a small strip with the owner's live droid,
// the plain status line and the live children. The detail (state, children, fix log) sits in
// the chat pane above the supervisor thread, where R4-VN talks.
import { useMemo } from 'react'
import { RailHead } from '../hero/RailHead'
import { childrenOf } from '../motion/childLinks'
import { liveChildren, supervisorStatus, supervisorViewOf, type SupervisorView } from '../data/supervisorCard'
import { useButler } from '../data/useButler'
import { useSource, type Snapshot } from '../data/useData'
import { useSupervisorFeed } from '../data/useSupervisorFeed'
import { workOf } from '../data/work'
import { navigate } from '../router'
import { openSupervisor, SUPERVISOR_NAME } from '../data/frontDesk'
import { LAPTOP, useMedia } from './useMedia'
import './SupervisorCard.css'

const TONE = { idle: 'c-d', supervising: 'c-w', waiting: 'c-n', failed: 'c-f', limit: 'c-f' } as const
const KID_TONE = { working: 'c-w', needs: 'c-n', idle: 'c-d', failed: 'c-f', done: 'c-d' } as const

// A child picked in the chat pane: the Desk opens its unit (a Desk already mounted ignores ?unit).
export const PICK_UNIT = 'nest:desk-unit'

// The supervisor's view from the snapshot and the asks Butler announced. Null: no supervisor.
export function useSupervisorView(snap: Snapshot, error?: string): SupervisorView | null {
  const src = useSource()
  const b = useButler()
  const msgs = b?.messages
  const feed = useSupervisorFeed()
  return useMemo(() => {
    if (!src.supervisor) return null
    const announced = (msgs ?? []).flatMap((m) => (m.ask ? [m.ask] : []))
    return supervisorViewOf({ present: true, error, children: childrenOf(snap.sections.children?.data), work: workOf(snap.sections.work), announced, inbox: snap.inbox, feed })
  }, [src.supervisor, msgs, snap, error, feed])
}

function Kids({ v, max, pick }: { v: SupervisorView; max?: number; pick: (unit: string) => void }) {
  const kids = liveChildren(v)
  if (!kids.length) return <div className="sup-empty dim">No live children.</div>
  const shown = max ? kids.slice(0, max) : kids
  return (
    <ul className="sup-kids" aria-label="Live children">
      {shown.map((k) => (
        <li key={k.id}><button type="button" className="sup-kid" disabled={!k.unit} title={k.unit ? 'Open on the Desk' : undefined} onClick={() => k.unit && pick(k.unit)}>
          <i className={`dot ${KID_TONE[k.state]}`} aria-hidden="true" />
          <b>{k.title}</b><span className="dim">{[k.project, k.kind].filter(Boolean).join(' · ')}</span>
        </button></li>
      ))}
      {max && kids.length > max && <li className="dim sm sup-more">+{kids.length - max} more</li>}
    </ul>
  )
}

function Fixes({ v }: { v: SupervisorView }) {
  if (!v.fixes.length) return <div className="sup-empty dim">No fixes logged yet.</div>
  return (
    <ol className="sup-fixes" aria-label="Fix log">
      {v.fixes.map((f, i) => <li key={i}><span className="ts">{f.at}</span><span className="f1">{f.text}</span>{f.child && <span className="dim">{f.child}</span>}</li>)}
    </ol>
  )
}

function Line({ v }: { v: SupervisorView }) {
  const s = supervisorStatus(v)
  return (
    <div className="sup-line">
      <b className="sup-name">{SUPERVISOR_NAME}</b>
      <span className={`sup-st ${TONE[s.state]}`}>{s.line}</span>
    </div>
  )
}

const Head = ({ v }: { v: SupervisorView }) => {
  const s = supervisorStatus(v)
  return <div className="sup-head"><RailHead mood={s.mood} working={s.state === 'supervising'} asks={v.ownerAsks} /></div>
}

// The Desk strip: droid, status line, up to four live children, and Details to the chat pane.
export function SupervisorStrip({ v, pick, open }: { v: SupervisorView; pick: (unit: string) => void; open?: () => void }) {
  const b = useButler()
  const lp = useMedia(LAPTOP)
  const s = supervisorStatus(v)
  const details = open ?? (() => { openSupervisor(); if (!lp) b?.setSheet(true) })
  return (
    <section className={`sup sup-strip s-${s.state}`} aria-label="Supervisor">
      <Head v={v} />
      <div className="sup-main"><Line v={v} /><Kids v={v} max={4} pick={pick} /></div>
      <div className="sup-acts"><button type="button" className="btn sm" onClick={details}>Details</button></div>
    </section>
  )
}

// The chat-pane detail above the supervisor thread: state, live children and the fix log.
export function SupervisorDetail({ v }: { v: SupervisorView }) {
  const s = supervisorStatus(v)
  const pick = (unit: string) => { navigate(`/desk?unit=${encodeURIComponent(unit)}`); dispatchEvent(new CustomEvent(PICK_UNIT, { detail: unit })) }
  return (
    <section className={`sup sup-detail s-${s.state}`} aria-label={`${SUPERVISOR_NAME} detail`}>
      <div className="sup-top"><Head v={v} /><Line v={v} /></div>
      <div className="sup-body">
        <div className="lbl"><span>Children · {liveChildren(v).length}</span></div><Kids v={v} pick={pick} />
        <div className="lbl"><span>Fix log · {v.fixes.length}</span></div><Fixes v={v} />
      </div>
    </section>
  )
}
