import { useState } from 'react'
import type { Agent, AskAnswer, Prompt } from '../data/live'
import { promptOf } from '../data/answered'
import { AskDock } from './AskDock'
import { promptOptions, promptView } from './prompt'

// How Nest names a live session or run.
export const agentName = (a: Agent) => (a.kind === 'run' ? a.label || a.run_id || String(a.pid) : a.title || a.project)

// The waiting prompt of a session, answered in place (item_358): the question dock for an
// AskUserQuestion, Allow once / Deny for a permission. Desk and Inbox render this one component.
// The `dk` wrapper carries the Desk prompt styles to any screen in every theme.
export function PromptAnswer({ a, who, busy, onAnswer, onCancel, onAsk }: {
  a: Agent
  who: string
  busy: boolean
  onAnswer: (key: 'allow' | 'deny') => void
  // Cancel on a question, when the screen confirms it first. Default: a deny at once.
  onCancel?: () => void
  onAsk: (answers: AskAnswer[]) => void
}) {
  const p = promptOf(a)
  if (!p) return null
  const view = promptView(p)
  if (view === 'questions') {
    return (
      <div className="dk pa">
        <AskDock key={p.id} id={p.id} who={who} questions={p.questions!} busy={busy}
          onSend={onAsk} onCancel={onCancel ?? (() => onAnswer('deny'))} />
      </div>
    )
  }
  return (
    <div className="dk pa">
      <div className="pq" role="group" aria-label={`Permission asked by ${who}`}>
        <div className="pqh"><span className="tool c-n">{p.tool}</span>{p.description && <span className="sm f1">{p.description}</span>}</div>
        <code className="pqc">{p.detail}</code>
        <PromptButtons p={p} busy={busy} onAnswer={onAnswer} />
        {p.agent_origin && <div className="sm">asked by agent [{p.agent_origin}], not by you.</div>}
      </div>
    </div>
  )
}

// Allow once / Deny for a permission. A work approval (push or MR in a work repo) asks once
// more on the exact text above before it allows (item_175, item_462).
export function PromptButtons({ p, busy, onAnswer, row = 'btnrow' }: {
  p: Prompt
  busy: boolean
  onAnswer: (key: 'allow' | 'deny') => void
  row?: string
}) {
  const [sure, setSure] = useState('')
  const approval = promptView(p) === 'approval'
  if (approval && sure === p.id) {
    return (
      <>
        <div className="sm">Work repo {p.work_approval}: allow exactly the command above, once.</div>
        <div className={row}>
          <button type="button" className="btn p" disabled={busy} onClick={() => onAnswer('allow')}>Allow this command</button>
          <button type="button" className="btn" disabled={busy} onClick={() => setSure('')}>Back</button>
        </div>
      </>
    )
  }
  return (
    <>
      <div className={row}>
        {promptOptions(p).map((o) => (
          <button type="button" key={o.key} className={`btn${o.key === 'allow' ? ' p' : ' x'}`} disabled={busy}
            onClick={() => (approval && o.key === 'allow' ? setSure(p.id) : onAnswer(o.key))}>{o.label}</button>
        ))}
      </div>
      {approval && <div className="sm">{p.truncated
        ? `Work repo ${p.work_approval}: the command is too long to show whole. Allow it in its window.`
        : `Work repo ${p.work_approval}: Allow asks again on this exact text.`}</div>}
    </>
  )
}
