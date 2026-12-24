import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { pickOf } from '../data/accountPick'
import type { Actions, ItemPrompt, QueueEntry, StartPreview, When } from '../data/live'
import { cleanOps, type Ops } from '../data/ops'
import { landing, startText, whyText } from '../data/startWhen'
import { useAppSnapshot, useSource } from '../data/useData'
import './StartCard.css'

// The Start card (item_443): a centred pop-up that starts a backlog item, full screen on the
// phone. How: a session with the owner, or a background run. When: each choice shows the start
// core expects, and the mini timeline marks the picked one.

const WHENS: { when: When; label: string; sub: string }[] = [
  { when: 'now', label: 'Now', sub: 'starts at once' },
  { when: 'next', label: 'Next free slot', sub: 'after the queued work' },
  { when: 'tonight', label: 'Tonight · AFK', sub: 'when the AFK window opens' },
  { when: 'daily', label: 'Every day', sub: 'repeats at a set time' },
]

export interface CardProps {
  p: ItemPrompt
  onClose: () => void
  onSession: (account?: string) => void
  // start: the expected start in words, empty when unknown.
  onQueued: (e: QueueEntry, start: string) => void
}

// Core's answer for a choice, or the text of its refusal.
const ask = (act: Actions, project: string, when: When, account: string, at?: string): Promise<StartPreview | string> =>
  act.queuePreview(project, { when, account: account || undefined, at }).catch((e: unknown) => (e instanceof Error ? e.message : String(e)))

export function StartCard({ p, now, onClose, onSession, onQueued }: CardProps & { now: Date }) {
  const src = useSource()
  const act = src.actions
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const opts = pickOf(useAppSnapshot())
  const resume = p.status === 'In progress'
  const [how, setHow] = useState<'me' | 'own'>(resume ? 'me' : 'own')
  const [when, setWhen] = useState<When>('next')
  const [at, setAt] = useState('09:00')
  const [account, setAccount] = useState('')
  // Per choice: core's answer, or the text of its refusal.
  const [seen, setSeen] = useState<Partial<Record<When, StartPreview | string>>>({})
  const [ops, setOps] = useState<Pick<Ops, 'lanes' | 'queue'>>({ lanes: [], queue: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => back?.focus?.()
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [busy, onClose])
  useEffect(() => {
    let on = true
    src.ops('').then((o) => { if (on) setOps(cleanOps(o)) }, () => {})
    return () => { on = false }
  }, [src])
  // Another account asks core again; an older answer is dropped.
  useEffect(() => {
    let on = true
    setSeen((s) => ({ daily: s.daily }))
    for (const { when: w } of WHENS) {
      if (w === 'daily') continue
      void ask(act, p.project, w, account).then((r) => { if (on) setSeen((s) => ({ ...s, [w]: r })) })
    }
    return () => { on = false }
  }, [act, p.project, account])
  // The daily time asks for its own choice only, once the typing stops.
  useEffect(() => {
    let on = true
    setSeen((s) => ({ ...s, daily: undefined }))
    if (!at) return
    const t = setTimeout(() => void ask(act, p.project, 'daily', account, at).then((r) => { if (on) setSeen((s) => ({ ...s, daily: r })) }), 250)
    return () => { on = false; clearTimeout(t) }
  }, [act, p.project, account, at])

  const known = seen[when]
  const picked = typeof known === 'object' ? known : undefined
  const noTime = how === 'own' && when === 'daily' && !at
  const go = async () => {
    if (how === 'me') { onSession(account || undefined); return }
    setBusy(true)
    setError('')
    try {
      const e = await act.queueAdd(p.project, p.short, p.title, { when, account: account || undefined, at: when === 'daily' ? at : undefined })
      onQueued(e, picked?.expected_start ? startText(picked, now) : '')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  const right = (w: When) => {
    const v = seen[w]
    if (w === 'daily' && !at) return 'pick a time'
    if (v === undefined) return 'checking…'
    return typeof v === 'string' ? 'time unknown' : startText(v, now)
  }
  const sub = (w: When, text: string) => { const v = seen[w]; return typeof v === 'string' ? v : whyText(v) || text }
  const ok = how === 'me' ? (resume ? 'Continue session' : 'Start session') : when === 'now' ? 'Start now' : 'Add to queue'

  const body = (
    <>
      <div className="scrim" onClick={busy ? undefined : onClose} aria-hidden="true" />
      <div ref={box} tabIndex={-1} className="startcard" role="dialog" aria-modal="true" aria-labelledby={id}>
        <header className="sc-h">
          <h2 id={id}><b>{resume ? 'Continue' : 'Start'}</b> {p.title}</h2>
          <span className="sc-m">{p.project} · {p.short}</span>
        </header>
        <div className="sc-body">
          <div className="sc-g" role="radiogroup" aria-label="How">
            <div className="sc-l">How</div>
            <div className="sc-how">
              <Choice on={how === 'me'} pick={() => setHow('me')} label="With me" sub="opens in Desk" />
              <Choice on={how === 'own'} pick={() => setHow('own')} label="On its own" sub="asks land in Inbox" />
            </div>
          </div>
          <div className="sc-g" role="radiogroup" aria-label="When">
            <div className="sc-l">When</div>
            {how === 'me'
              ? <Choice on pick={() => {}} label="Now" sub="a session takes no run slot" right={account ? `now · ${account}` : 'now'} />
              : WHENS.map((w) => (
                <Choice key={w.when} on={when === w.when} pick={() => setWhen(w.when)} label={w.label} sub={sub(w.when, w.sub)} right={right(w.when)} />
              ))}
            {how === 'own' && when === 'daily' && (
              <label className="sc-f">Time<input className="field" type="time" value={at} onChange={(e) => setAt(e.target.value)} disabled={busy} /></label>
            )}
          </div>
          <Lands ops={ops} p={how === 'me' ? { project: p.project, account: account || undefined, expected_start: now.toISOString() } : picked} now={now} />
          <div className="sc-g">
            <div className="sc-l">Details</div>
            <label className="sc-f">Account
              <select className="field" value={account} onChange={(e) => setAccount(e.target.value)} disabled={busy}>
                <option value="">auto · a free account</option>
                {opts.map((o) => <option key={o.name} value={o.name}>{o.label}</option>)}
              </select>
            </label>
            {how === 'me' && opts.some((o) => o.name === account && o.live) && <div className="sc-n">{account} has a live session: this opens a second one.</div>}
            {how === 'me'
              ? <details className="sc-p"><summary>Prompt</summary><div className="quote">{p.prompt}</div></details>
              : <div className="sc-n">Builds on a branch. Never pushes.</div>}
          </div>
        </div>
        <footer className="sc-b">
          {error && <div className="err" role="alert">{error}</div>}
          <button type="button" className="btn p" onClick={() => void go()} disabled={busy || noTime} aria-busy={busy}>{busy ? 'Working…' : ok}</button>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        </footer>
      </div>
    </>
  )
  return typeof document === 'undefined' ? body : createPortal(body, document.body)
}

function Choice({ on, pick, label, sub, right }: { on: boolean; pick: () => void; label: string; sub: string; right?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`sc-c${on ? ' on' : ''}`} onClick={pick}>
      <i aria-hidden="true" />
      <span className="sc-t"><b>{label}</b><span>{sub}</span></span>
      {right && <span className="sc-r">{right}</span>}
    </button>
  )
}

const pct = (v: number) => `${(v * 100).toFixed(2)}%`

export function Lands({ ops, p, now }: { ops: Pick<Ops, 'lanes' | 'queue'>; p?: StartPreview; now: Date }) {
  const l = landing(ops, p, now)
  return (
    <div className="sc-g">
      <div className="sc-l">Where it lands</div>
      <div className="sc-tl" role="img" aria-label={p ? `Expected start: ${startText(p, now)}` : 'Expected start not known yet'}>
        {l.rows.map((r, i) => (
          <div key={i} className="sc-row">
            <span className="sc-a">{l.rows[i - 1]?.account === r.account ? '' : r.account}</span>
            <span className="sc-x">
              {r.bars.map((b) => <span key={b.key} className={`sc-bar k-${b.kind}`} style={{ left: pct(b.from), width: pct(b.to - b.from) }} title={b.title}>{b.title}</span>)}
              <i className="sc-now" style={{ left: pct(l.now) }} />
            </span>
          </div>
        ))}
        <div className="sc-row sc-ax">
          <span className="sc-a" />
          <span className="sc-x">{l.ticks.map((t) => <span key={t.at} className={t.at > 0.92 ? 'end' : t.at < 0.05 ? 'beg' : undefined} style={{ left: pct(t.at) }}>{t.label}</span>)}</span>
        </div>
      </div>
      <div className="sc-n">
        {p && !p.expected_start ? 'No expected start yet, no mark. ' : ''}{l.more > 0 ? `${l.more} more rows. ` : ''}Bars ahead mark the start, not the length.
      </div>
    </div>
  )
}

export interface Toast { text: string; undo?: () => void }
export function StartToast({ text, undo }: Toast) {
  const body = (
    <div className="sc-toast" role="status"><span>{text}</span>{undo && <button type="button" className="btn sm" onClick={undo}>Undo</button>}</div>
  )
  return typeof document === 'undefined' ? body : createPortal(body, document.body)
}
