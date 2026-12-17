import { useEffect, useRef, useState } from 'react'
import type { ButlerMsg } from '../data/butler'
import { partialText } from '../data/conversation'
import { agentLine, askButtons, OPEN_SUPERVISOR, SUPERVISOR_NAME, threadKey, type Thread } from '../data/frontDesk'
import { useButlerState } from '../data/useButler'
import { useSource, type Snapshot } from '../data/useData'
import type { GateQuestion, InboxItem } from '../data/types'
import { time } from '../format'
import { Link } from '../router'
import { useDraft } from './draft'
import { enterSubmits, rowsOf } from './keys'
import { Reply } from './Reply'
import { stickBottom } from './stickBottom'
import { SupervisorDetail, useSupervisorView } from './SupervisorCard'

// Butler is the front desk for the supervisor (item_415): the thread list, the supervisor thread
// and the asks Butler announces once in its own chat.

const PICK_KEY = 'nest.thread'

// The thread the owner picked, remembered; CR-0W when the pick is gone.
export function useThreadPick(threads: Thread[]): [Thread, (t: Thread) => void] {
  const [key, setKey] = useState(() => { try { return localStorage.getItem(PICK_KEY) ?? 'butler' } catch { return 'butler' } })
  const pick = (t: Thread) => {
    const k = threadKey(t)
    try { localStorage.setItem(PICK_KEY, k) } catch { /* storage off: the pick lasts the visit */ }
    setKey(k)
  }
  useEffect(() => {
    const on = () => setKey('supervisor')
    addEventListener(OPEN_SUPERVISOR, on)
    return () => removeEventListener(OPEN_SUPERVISOR, on)
  }, [])
  return [threads.find((t) => threadKey(t) === key) ?? threads[0], pick]
}

export { SUPERVISOR_NAME }
const threadName = (t: Thread) => (t.kind === 'butler' ? 'CR-0W' : SUPERVISOR_NAME)

// The thread list: CR-0W, then the supervisor. Child sessions live on the Desk.
export function ThreadList({ threads, at, pick }: { threads: Thread[]; at: Thread; pick: (t: Thread) => void }) {
  return (
    <nav className="rl-threads" aria-label="Conversations">
      {threads.map((t) => {
        const on = threadKey(t) === threadKey(at)
        return (
          <button key={threadKey(t)} type="button" className={`rl-thread k-${t.kind}${on ? ' on' : ''}`} aria-current={on ? 'true' : undefined}
            title={threadName(t)} onClick={() => pick(t)}>
            <i className="dot" aria-hidden="true" />
            <span>{threadName(t)}</span>
          </button>
        )
      })}
    </nav>
  )
}

// A line from the owner, or from another agent: forwarded lines show `<name> · agent`.
export function YouMsg({ text, ts }: { text: string; ts?: string }) {
  const fwd = agentLine(text)
  if (!fwd) {
    return (
      <li className="rl-msg you">
        <span className="rl-who"><b className="nm" data-n="You">you</b>{ts && <span className="ts"> · {time(ts)}</span>}</span>
        <div className="rl-bub"><p>{text}</p></div>
      </li>
    )
  }
  return (
    <li className="rl-msg cr agent">
      <span className="rl-who"><i className="dot" aria-hidden="true" /><b className="nm">{fwd.from}</b><span className="ts"> · agent{ts && ` · ${time(ts)}`}</span></span>
      <div className="rl-bub"><p>{fwd.text}</p></div>
    </li>
  )
}

// A supervisor ask Butler announced (item_415). Small: the bold question and numbered buttons,
// 0 the recommendation; one click answers it. Big: the question and the Inbox link.
export function InboxAskMsg({ m, inbox }: { m: ButlerMsg; inbox?: InboxItem[] }) {
  const src = useSource()
  const a = m.ask!
  const row = inbox?.find((i) => i.id === `ask/${a.id}`)
  const [picked, setPicked] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // The chat line alone does not know the ask was answered elsewhere (item_468): an ask that is
  // no open Inbox row is read by id, and only an open ask keeps its link or buttons.
  const [live, setLive] = useState<GateQuestion>()
  const openRow = row?.state === 'open'
  useEffect(() => {
    if (openRow || !src.askQuestion) return
    let on = true
    src.askQuestion(a.id).then((q) => { if (on) setLive(q) }, () => {})
    return () => { on = false }
  }, [a.id, openRow, src])
  const done = askDone(live)
  const closed = picked || (row && row.state !== 'open' ? row.state : '') || done.state
  const answer = async (option: number, label: string) => {
    setBusy(true)
    setErr('')
    try {
      await src.actions.askAnswer(a.id, String(option))
      setPicked(label)
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }
  const who = a.child || a.project || 'supervisor'
  return (
    <li className="rl-msg ask inbox-ask" aria-label={`${who} asks: ${a.question}`}>
      <span className="rl-who"><i className="dot" aria-hidden="true" />{SUPERVISOR_NAME} · agent<span className="ts"> · for {who} · {time(m.ts)}</span></span>
      <p className="rl-q"><b>{a.question}</b></p>
      {closed ? (
        <p className="rl-ask-done">{picked ? `Answered: ${picked}` : done.text || `This ask is ${closed}.`}</p>
      ) : a.big ? (
        <span className="rl-chips">{(m.chips ?? [{ label: 'Open inbox', href: '/inbox' }]).map((c) => <Link key={c.href + c.label} href={c.href} className="rl-chip">{c.label}</Link>)}</span>
      ) : (
        <span className="rl-ask-opts">
          {askButtons(a).map((b) => (
            <button key={b.option} type="button" className={b.rec ? 'btn p' : 'btn'} disabled={busy} onClick={() => void answer(b.option, b.label)}
              title={b.rec ? 'Recommended' : undefined}>
              <b className="n">{b.n}</b>{b.label}
            </button>
          ))}
        </span>
      )}
      {err && <p className="rl-err c-f" role="alert">{err}</p>}
    </li>
  )
}

// The closed state of an ask read by id: Answered with the picked labels or the owner's words,
// or Cancelled. Open or unknown: nothing, the card stays as announced.
export function askDone(q: GateQuestion | undefined): { state: string; text: string } {
  if (!q || !q.state || q.state === 'open') return { state: '', text: '' }
  if (q.state === 'dropped') return { state: 'cancelled', text: 'Cancelled.' }
  const x = q.answer
  const picks = (x?.picks ?? []).map((p) => q.choices?.find((c) => c.id === p)?.label ?? p)
  const words = [...picks, x?.other].filter(Boolean).join(', ')
  return { state: 'answered', text: words ? `Answered: ${words}` : 'Answered.' }
}

function useStick(n: unknown[]) {
  const log = useRef<HTMLOListElement>(null)
  const stick = useRef<ReturnType<typeof stickBottom> | null>(null)
  useEffect(() => {
    const el = log.current
    if (!el) return
    stick.current = stickBottom(el)
    return () => { stick.current?.stop(); stick.current = null }
  }, [])
  useEffect(() => { stick.current?.follow() }, n)
  return log
}

function Composer({ draft, label, placeholder, send }: { draft: string; label: string; placeholder: string; send: (t: string) => Promise<boolean> }) {
  const [text, setText] = useDraft(draft)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true)
    if (await send(t)) setText('')
    setBusy(false)
  }
  return (
    <form className="rl-foot" onSubmit={(e) => { e.preventDefault(); void go() }}>
      <div className="rl-in">
        <textarea value={text} rows={rowsOf(text, 4)} placeholder={placeholder} aria-label={label}
          onChange={(e) => setText(e.target.value)} onKeyDown={enterSubmits} />
        <button type="submit" disabled={!text.trim() || busy}>Send</button>
      </div>
    </form>
  )
}

// The supervisor's own conversation: read it, reply in the owner's words.
export function SupervisorThread({ snap }: { snap: Snapshot }) {
  const src = useSource()
  const s = useButlerState(src.supervisor, 'supervisor')
  const v = useSupervisorView(snap, s?.error)
  const log = useStick([s?.messages.length, s?.partial, s?.busy])
  if (!s) return null
  return (
    <>
      {v && <SupervisorDetail v={v} />}
      <ol className="rl-log" ref={log} aria-live="polite">
        {!s.messages.length && !s.busy && <li className="rl-msg note">The supervisor has said nothing yet.</li>}
        {s.messages.map((m) => (m.role === 'you' ? <YouMsg key={m.seq} text={m.text} ts={m.ts} />
          : m.role === 'crow' ? (
            <li key={m.seq} className="rl-msg cr">
              <span className="rl-who"><i className="dot" aria-hidden="true" /><b className="nm">{SUPERVISOR_NAME}</b><span className="ts"> · {time(m.ts)}</span></span>
              <div className="rl-bub"><Reply text={m.text} /></div>
            </li>
          ) : <li key={m.seq} className={`rl-msg ${m.role === 'tool' ? 'tool' : 'note'}`}>{m.text}</li>))}
        {s.busy && (
          <li className="rl-msg cr typing">
            <span className="rl-who"><i className="dot" aria-hidden="true" />{SUPERVISOR_NAME}</span>
            <div className="rl-bub">{s.partial ? <Reply text={partialText(s.partial)} /> : <p>…</p>}</div>
          </li>
        )}
      </ol>
      {s.error && <p className="rl-err c-f" role="alert">{s.error}</p>}
      <Composer draft="thread.supervisor" label={`Reply to ${SUPERVISOR_NAME}`} placeholder={`Reply to ${SUPERVISOR_NAME}…`}
        send={async (t) => { await s.say(t, 'nest'); return true }} />
    </>
  )
}
