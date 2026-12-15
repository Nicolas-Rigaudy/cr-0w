import type { Agent, AskAnswer } from '../data/live'
import { promptOf } from '../data/answered'
import { AskDock } from './AskDock'
import { promptView } from './prompt'

// How Nest names a live session or run.
export const agentName = (a: Agent) => (a.kind === 'run' ? a.label || a.run_id || String(a.pid) : a.title || a.project)

// The waiting prompt of a session, answered in place (item_358): the question dock for an
// AskUserQuestion, Allow once / Deny for a permission. Desk and Inbox render this one component.
// The `dk` wrapper carries the Desk prompt styles to any screen in every theme.
export function PromptAnswer({ a, who, busy, onAnswer, onAsk }: {
  a: Agent
  who: string
  busy: boolean
  onAnswer: (key: 'allow' | 'deny') => void
  onAsk: (answers: AskAnswer[]) => void
}) {
  const p = promptOf(a)
  if (!p) return null
  const view = promptView(p)
  if (view === 'questions') {
    return (
      <div className="dk pa">
        <AskDock key={p.id} id={p.id} who={who} questions={p.questions!} busy={busy}
          onSend={onAsk} onCancel={() => onAnswer('deny')} />
      </div>
    )
  }
  return (
    <div className="dk pa">
      <div className="pq" role="group" aria-label={`Permission asked by ${who}`}>
        <div className="pqh"><span className="tool c-n">{p.tool}</span>{p.description && <span className="sm f1">{p.description}</span>}</div>
        <code className="pqc">{p.detail}</code>
        <div className="btnrow">
          {view === 'approval'
            ? <button type="button" className="btn p" disabled title="Approvals arrive with the approvals screen">Open in approvals</button>
            : p.options.map((o) => (
              <button type="button" key={o.key} className={`btn${o.key === 'allow' ? ' p' : ' x'}`} disabled={busy} onClick={() => onAnswer(o.key)}>{o.label}</button>
            ))}
        </div>
        {p.agent_origin && <div className="sm">asked by agent [{p.agent_origin}]: answer in the session.</div>}
        {p.work_approval && <div className="sm">Work repo {p.work_approval}: give it on the exact text in approvals.</div>}
      </div>
    </div>
  )
}
