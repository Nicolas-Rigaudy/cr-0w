import { useEffect, useMemo, useRef, useState } from 'react'
import type { ButlerMsg } from '../data/butler'
import { blocksOf, partialText } from '../data/conversation'
import { agentLine, askButtons, threadKey, type Thread } from '../data/frontDesk'
import { useButlerState } from '../data/useButler'
import { useConversation } from '../data/useConversation'
import { useSource } from '../data/useData'
import type { InboxItem } from '../data/types'
import { time } from '../format'
import { Link } from '../router'
import { useDraft } from './draft'
import { enterSubmits, rowsOf } from './keys'
import { Reply } from './Reply'
import { stickBottom } from './stickBottom'

// Butler is the front desk for the supervisor (item_415): the thread list, the supervisor and
// child threads, and the asks Butler announces once in its own chat.

const PICK_KEY = 'nest.thread'

// The thread the owner picked, remembered; Butler when the pick is gone (a child that ended).
export function useThreadPick(threads: Thread[]): [Thread, (t: Thread) => void] {
  const [key, setKey] = useState(() => { try { return localStorage.getItem(PICK_KEY) ?? 'butler' } catch { return 'butler' } })
  const pick = (t: Thread) => {
    const k = threadKey(t)
    try { localStorage.setItem(PICK_KEY, k) } catch { /* storage off: the pick lasts the visit */ }
    setKey(k)
  }
  return [threads.find((t) => threadKey(t) === key) ?? threads[0], pick]
}

const threadName = (t: Thread) => (t.kind === 'butler' ? 'CR-0W' : t.kind === 'supervisor' ? 'Supervisor' : t.name)

// The thread list: CR-0W first, then the supervisor, then one row per live child. It scrolls.
export function ThreadList({ threads, at, pick }: { threads: Thread[]; at: Thread; pick: (t: Thread) => void }) {
  return (
    <nav className="rl-threads" aria-label="Conversations">
      {threads.map((t) => {
        const on = threadKey(t) === threadKey(at)
        return (
          <button key={threadKey(t)} type="button" className={`rl-thread k-${t.kind}${on ? ' on' : ''}`} aria-current={on ? 'true' : undefined}
            title={t.kind === 'child' ? `${t.name}: ${t.title}` : threadName(t)} onClick={() => pick(t)}>
            <i className={`dot${t.kind === 'child' ? ` s-${t.state}` : ''}`} aria-hidden="true" />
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
  const closed = picked || (row && row.state !== 'open' ? row.state : '')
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
      <span className="rl-who"><i className="dot" aria-hidden="true" />supervisor · agent<span className="ts"> · for {who} · {time(m.ts)}</span></span>
      <p className="rl-q"><b>{a.question}</b></p>
      {a.big ? (
        <span className="rl-chips">{(m.chips ?? [{ label: 'Open inbox', href: '/inbox' }]).map((c) => <Link key={c.href + c.label} href={c.href} className="rl-chip">{c.label}</Link>)}</span>
      ) : closed ? (
        <p className="rl-ask-done">{picked ? `Answered: ${picked}` : `This ask is ${closed}.`}</p>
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
export function SupervisorThread() {
  const src = useSource()
  const s = useButlerState(src.supervisor, 'supervisor')
  const log = useStick([s?.messages.length, s?.partial, s?.busy])
  if (!s) return null
  return (
    <>
      <ol className="rl-log" ref={log} aria-live="polite">
        {!s.messages.length && !s.busy && <li className="rl-msg note">The supervisor has said nothing yet.</li>}
        {s.messages.map((m) => (m.role === 'you' ? <YouMsg key={m.seq} text={m.text} ts={m.ts} />
          : m.role === 'crow' ? (
            <li key={m.seq} className="rl-msg cr">
              <span className="rl-who"><i className="dot" aria-hidden="true" /><b className="nm">supervisor</b><span className="ts"> · {time(m.ts)}</span></span>
              <div className="rl-bub"><Reply text={m.text} /></div>
            </li>
          ) : <li key={m.seq} className={`rl-msg ${m.role === 'tool' ? 'tool' : 'note'}`}>{m.text}</li>))}
        {s.busy && (
          <li className="rl-msg cr typing">
            <span className="rl-who"><i className="dot" aria-hidden="true" />supervisor</span>
            <div className="rl-bub">{s.partial ? <Reply text={partialText(s.partial)} /> : <p>…</p>}</div>
          </li>
        )}
      </ol>
      {s.error && <p className="rl-err c-f" role="alert">{s.error}</p>}
      <Composer draft="thread.supervisor" label="Reply to the supervisor" placeholder="Reply to the supervisor…"
        send={async (t) => { await s.say(t, 'nest'); return true }} />
    </>
  )
}

// A live child's session: its conversation, and a reply in the owner's words (crow-focus send).
export function ChildThread({ t }: { t: Extract<Thread, { kind: 'child' }> }) {
  const src = useSource()
  const c = useConversation({ pid: t.pid })
  const blocks = useMemo(() => blocksOf(c.entries), [c.entries])
  const [err, setErr] = useState('')
  const log = useStick([blocks.length])
  return (
    <>
      <ol className="rl-log" ref={log} aria-live="polite">
        <li className="rl-msg note">{t.title || t.name} · {t.state || 'live'}</li>
        {c.more && <li className="rl-msg note"><button type="button" className="bare sm" onClick={() => void c.earlier()}>Earlier</button></li>}
        {c.loading && !blocks.length && <li className="rl-msg note">Reading the session…</li>}
        {blocks.map((b) => (b.kind === 'tools'
          ? <li key={b.id} className="rl-msg tool">{b.calls} call{b.calls === 1 ? '' : 's'} · {b.tools.join(', ') || 'tools'}</li>
          : b.kind === 'me' ? <YouMsg key={b.id} text={b.text} ts={b.at} />
            : (
              <li key={b.id} className="rl-msg cr">
                {b.who && <span className="rl-who"><i className="dot" aria-hidden="true" /><b className="nm">{t.name}</b><span className="ts"> · {time(b.at)}</span></span>}
                <div className="rl-bub"><Reply text={b.text} /></div>
              </li>
            )))}
      </ol>
      {(err || c.error) && <p className="rl-err c-f" role="alert">{err || c.error}</p>}
      <Composer draft={`thread.child.${t.id}`} label={`Message ${t.name}`} placeholder={`Message ${t.name}…`}
        send={async (text) => {
          try {
            const r = await src.actions.send(t.pid, text)
            if (!r.ok) { setErr(r.message || 'send failed'); return false }
            setErr('')
            void c.refresh()
            return true
          } catch (e) {
            setErr((e as Error).message)
            return false
          }
        }} />
    </>
  )
}
