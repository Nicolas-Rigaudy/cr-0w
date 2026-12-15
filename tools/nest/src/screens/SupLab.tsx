// Supervisor card boards (item_416 AC1): one board per layout, the card in its Desk slot
// with two live children, then the five states side by side. Open with /lab?view=sup&opt=A.
import type { ReactNode } from 'react'
import { SupervisorCard, type SupLayout } from '../ui/SupervisorCard'
import type { SupChild, SupervisorView } from '../data/supervisorCard'

const KIDS: SupChild[] = [
  { id: 'k1', title: 'Desk supervisor card', project: 'cr-0w', state: 'working', kind: 'run' },
  { id: 'k2', title: 'Lambda review threads', project: 'lambda', state: 'needs', kind: 'session' },
  { id: 'k3', title: 'Weekly slides', project: 'cr-0w', state: 'done', kind: 'mission' },
]
const FIXES = [
  { at: '14:02', text: 'restarted a run stuck on a lock', child: 'Desk supervisor card' },
  { at: '13:40', text: 'answered a path question from the item', child: 'Lambda review threads' },
  { at: '11:15', text: 'moved a run to another account after a limit' },
]
const base: SupervisorView = { alive: true, ownerAsks: 0, children: KIDS, fixes: FIXES }
export const SUP_STATES: Array<[string, SupervisorView]> = [
  ['idle', { ...base, children: [KIDS[2]], fixes: [] }],
  ['supervising 2', base],
  ['waiting for you', { ...base, ownerAsks: 1 }],
  ['failed', { ...base, alive: false, failed: 'could not start' }],
  ['limit reached', { ...base, limitUntil: '18:00' }],
]

const NOTE: Record<SupLayout, [string, string]> = {
  A: ['Strip', 'A full-width strip under the launcher. Small droid, status line, up to four live children inline. Fix log opens as a drop-down.'],
  B: ['Side card', 'A card on top of the detail column. Bigger droid, status line and Chat; children and fix log as two tabs.'],
  C: ['Dock', 'A compact dock at the top of the panes: droid and status line only. A click opens children, fix log and Chat.'],
}

const Ghost = ({ t, n = 3 }: { t: string; n?: number }) => (
  <section className="deck sl-ghost" aria-hidden="true"><div className="dt"><span>{t}</span></div>{Array.from({ length: n }, (_, i) => <div key={i} className="sl-row" />)}</section>
)

function DeskFrame({ opt, card }: { opt: SupLayout; card: ReactNode }) {
  return (
    <div className="dk sl-desk">
      <div className="sl-launch" aria-hidden="true">new task… project, prompt</div>
      {opt === 'A' && card}
      <div className="sl-grid">
        <div className="sl-panes">
          {opt === 'C' && card}
          <Ghost t="Needs you" n={1} /><Ghost t="Moving" n={3} /><Ghost t="Idle" n={2} />
        </div>
        <div className="sl-side">
          {opt === 'B' && card}
          <Ghost t="Detail" n={5} />
        </div>
      </div>
    </div>
  )
}

export function SupLab({ opt }: { opt: SupLayout }) {
  const [name, note] = NOTE[opt]
  return (
    <div className="sup-lab">
      <h2><b>{opt}</b> {name}</h2>
      <p className="dim">{note}</p>
      <DeskFrame opt={opt} card={<SupervisorCard v={base} layout={opt} opened={opt === 'C'} />} />
      <h3 className="dim">States</h3>
      <div className={`sl-states o-${opt}`}>
        {SUP_STATES.map(([label, v]) => (
          <div key={label} className="sl-state dk"><span className="lab-th">{label}</span><SupervisorCard v={v} layout={opt} /></div>
        ))}
      </div>
    </div>
  )
}
