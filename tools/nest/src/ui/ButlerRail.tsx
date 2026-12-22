import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKey, type ReactNode } from 'react'
import { partialText } from '../data/conversation'
import { isCommand, type ButlerAsk, type ButlerMsg } from '../data/butler'
import { agentLine, OPEN_SUPERVISOR, threadsOf } from '../data/frontDesk'
import { accountsOf, type AskAnswer } from '../data/live'
import type { InboxItem } from '../data/types'
import { useButler } from '../data/useButler'
import { useSource, type Snapshot } from '../data/useData'
import { InboxAskMsg, SupervisorThread, ThreadList, useThreadPick, YouMsg } from './FrontDesk'
import { time } from '../format'
import { heroLiveOf, heroModel, type HeroModel } from '../hero/model'
import { RailHead } from '../hero/RailHead'
import { RoamHead } from '../hero/RoamHead'
import { motionOn } from '../motion/system'
import { Link, navigate } from '../router'
import { enterSubmits, rowsOf } from './keys'
import { HomeHud } from './HomeHud'
import { BriefPin } from './Brief'
import { Reply } from './Reply'
import { HOME_W, HOME_W_KEY, RAIL_W, RAIL_W_KEY, useRailWidth } from './railWidth'
import { stickBottom } from './stickBottom'
import { useDraft } from './draft'
import { AskDock } from './AskDock'

const FOLD_KEY = 'nest.rail'
// Home keeps its own fold (item_259).
const HOME_FOLD_KEY = 'nest.rail.home'

type Fold = 'folded' | 'open' | null

// An open permission ask (item_253): the exact command and Allow / Deny. Unanswered, core
// denies it at the expiry time. An AskUserQuestion (item_474) shows the option cards Desk and
// Inbox use; Cancel is a deny.
export function AskRow({ a, answer }: { a: ButlerAsk; answer: (id: string, allow: boolean, answers?: AskAnswer[]) => Promise<void> }) {
  if (a.questions?.length) {
    return (
      <li className="rl-msg q">
        <span className="rl-who"><span className="ts">no answer by {time(a.expires)}: CR-0W asks again in text</span></span>
        <div className="dk pa">
          <AskDock key={a.id} id={`butler.${a.id}`} who="CR-0W" questions={a.questions} busy={false}
            onSend={(x) => void answer(a.id, true, x)} onCancel={() => void answer(a.id, false)} />
        </div>
      </li>
    )
  }
  return (
    <li className="rl-msg ask" aria-label={`CR-0W asks to run ${a.tool}`}>
      <span className="rl-who"><i className="dot" aria-hidden="true" />cr-0w asks<span className="ts"> · {a.tool} · denied at {time(a.expires)} if unanswered</span></span>
      <code className="rl-code">{a.text}</code>
      <span className="rl-ask-btns">
        <button type="button" className="btn p" onClick={() => void answer(a.id, true)}>Allow</button>
        <button type="button" className="btn" onClick={() => void answer(a.id, false)}>Deny</button>
      </span>
    </li>
  )
}

// The owner's fold choice, remembered; null until they pick one.
function useFold(key: string, auto: boolean): [boolean, () => void] {
  const [pick, setPick] = useState<Fold>(() => {
    try { const v = localStorage.getItem(key); return v === 'folded' || v === 'open' ? v : null } catch { return null }
  })
  const folded = pick ? pick === 'folded' : auto
  const now = useRef(folded)
  now.current = folded
  const toggle = () => {
    const next: Fold = now.current ? 'open' : 'folded'
    try { localStorage.setItem(key, next) } catch { /* storage off: fold lasts the visit */ }
    setPick(next)
  }
  // Ctrl B is Nest's one shortcut: it folds and opens the butler.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyB') { e.preventDefault(); toggle() }
    }
    window.addEventListener('keydown', key)
    const show = () => { if (now.current) toggle() }
    addEventListener(OPEN_SUPERVISOR, show)
    return () => { window.removeEventListener('keydown', key); removeEventListener(OPEN_SUPERVISOR, show) }
  }, [])
  return [folded, toggle]
}

// Mood label subject: the failed project, the first one asking, or the live count.
export function railLabel(m: HeroModel): string {
  const by = (st: string) => m.projects.find((p) => p.state === st)
  if (m.mood === 'fail') return `fail · ${by('failed')?.name ?? 'run'}`
  if (m.mood === 'ask') return `ask · ${by('needs')?.name ?? `${m.asks} waiting`}`
  if (m.mood === 'run') return `run · ${m.projects.filter((p) => p.state === 'working').length} live`
  return 'idle'
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

// Note text with `code` spans: a login failure carries the command to copy.
function noteText(t: string) {
  return t.split('`').map((part, i) => (i % 2 ? <code key={i} className="rl-code">{part}</code> : part))
}

export function Msg({ m, inbox }: { m: ButlerMsg; inbox?: InboxItem[] }) {
  if (m.role === 'tool') return <li className="rl-msg tool">{m.text}</li>
  if (m.role === 'note') return <li className="rl-msg note">{noteText(m.text)}</li>
  // A wrap past the context cap (item_254): one chat, a divider where the new session starts.
  if (m.role === 'fresh') return <li className="rl-msg fresh" role="separator"><span>fresh start · {time(m.ts)}</span></li>
  // A supervisor ask Butler announced once (item_415).
  if (m.role === 'ask' && m.ask) return <InboxAskMsg m={m} inbox={inbox} />
  const you = m.role === 'you'
  if (you && agentLine(m.text)) return <YouMsg text={m.text} ts={m.ts} />
  return (
    <li className={`rl-msg ${you ? 'you' : 'cr'}`}>
      <span className="rl-who">{you ? '' : <i className="dot" aria-hidden="true" />}<b className="nm" data-n={you ? 'You' : 'CR-0W'}>{you ? 'you' : 'cr-0w'}</b><span className="ts"> · {time(m.ts)}</span></span>
      <div className="rl-bub">{you ? <p>{m.text}</p> : <Reply text={m.text} />}</div>
      {m.chips?.length ? (
        <span className="rl-chips">{m.chips.map((c) => <Link key={c.href + c.label} href={c.href} className="rl-chip">{c.label}</Link>)}</span>
      ) : null}
    </li>
  )
}

// Butler rail (item_176, board desk-rail-a): CR-0W on the right of every laptop screen.
// Hero on top, the hero line, the conversation, then the account and the input. A grip on the
// left edge sets the width (item_256). The fold button folds it to a strip, remembered.
// Home (item_259, board H3): the right third next to the hero, open and 480px wide by default,
// with its own fold and width; the HUD card (needs you, next, running) replaces head and line.
export function ButlerRail({ snap, home = false }: { snap: Snapshot; home?: boolean }) {
  const b = useButler()
  const [folded, fold] = useFold(home ? HOME_FOLD_KEY : FOLD_KEY, false)
  const m = useMemo(() => heroModel(snap.missions, snap.inbox, heroLiveOf(snap.sections), snap.now), [snap])
  const working = m.projects.some((p) => p.state === 'working')
  const grip = useRailWidth(home ? HOME_W_KEY : RAIL_W_KEY, home ? HOME_W : RAIL_W)

  // Chat morph (item_420 S1): the roaming head stays on through the opening and grows into the
  // rail head slot; the rail head shows once it lands.
  // Set during render on the fold change, so the head never unmounts in between (Ctrl B too).
  const [morph, setMorph] = useState(false)
  const [was, setWas] = useState(folded)
  const roam = !home && motionOn()
  if (was !== folded) { setWas(folded); setMorph(!folded && roam) }
  const open = () => { if (folded) fold() }

  if (!b) return null
  const label = railLabel(m)
  const head = roam && (folded || morph)
    ? <RoamHead key="roam" mood={m.mood} working={working} waits={m.mood === 'fail' || m.mood === 'ask' ? `${m.mood}:${m.asks}` : ''} docked={!folded} open={open} done={() => setMorph(false)} />
    : null

  if (folded) {
    return (<>
      <aside className="b-rail folded" aria-label="CR-0W">
        <button type="button" className="rl-strip" onClick={open} title="Open CR-0W" aria-expanded="false">
          <i className={`dia m-${m.mood}`} aria-hidden="true" />
          <span className="rl-vert">{label}</span>
          {b.busy && <i className="rl-busy" aria-label="CR-0W is answering" />}
        </button>
      </aside>
      {head}
    </>)
  }

  return (<>
    <aside className={`b-rail${home ? ' home-rail' : ''}${morph ? ' morph' : ''}`} aria-label="CR-0W">
      <div className="rl-grip" {...grip} />
      <div className={home ? 'rl-hdr' : 'rl-hdr plain'}>
        <div className="rl-top">
          <span className={`rl-mood m-${m.mood}`}><i className="dia" aria-hidden="true" />{label}</span>
          <button type="button" className="rl-kbd" onClick={fold} title="Fold (Ctrl B)" aria-expanded="true">Fold</button>
        </div>
        {home && <HomeHud snap={snap} />}
      </div>
      {!home && <RailHead mood={m.mood} working={working} asks={m.asks} />}
      {!home && <p className="rl-line"><b>cr-0w</b> › {lower(m.line)}<span className="cur" aria-hidden="true">▌</span></p>}
      <ButlerChat snap={snap} fold={fold} framed={home} />
    </aside>
    {head}
  </>)
}

// Clear starts a new conversation. The first click arms it for a few seconds, the second clears.
const ARM_MS = 3000

function ClearChat({ clear, empty }: { clear: () => Promise<void>; empty: boolean }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), ARM_MS)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button type="button" className={`rl-clear${armed ? ' armed' : ''}`} disabled={empty}
      title="Start a new conversation: CR-0W forgets this one" onClick={() => { if (!armed) return setArmed(true); setArmed(false); void clear() }}>
      {armed ? 'Clear it?' : 'Clear'}
    </button>
  )
}

// The conversation and its input (the rail body). Framed (Home): a titled panel with Clear in
// its header; otherwise Clear sits in the account row. Above it, the thread list (item_415):
// CR-0W first, then the supervisor; shown once there is more than CR-0W.
export function ButlerChat(p: { snap: Snapshot; fold?: () => void; close?: () => void; framed?: boolean }) {
  const src = useSource()
  const threads = useMemo(() => threadsOf(!!src.supervisor), [src.supervisor])
  const [at, pick] = useThreadPick(threads)
  const list = threads.length > 1 ? <ThreadList threads={threads} at={at} pick={pick} /> : null
  if (at.kind === 'butler') return <ButlerThread {...p} list={list} />
  const body = (
    <>
      {list}
      <SupervisorThread key="supervisor" snap={p.snap} />
    </>
  )
  if (!p.framed) return body
  return <section className="hpn hh-chat" aria-label="Conversations"><div className="hpn-h">Conversations</div>{body}</section>
}

function ButlerThread({ snap, fold, close, framed = false, list }: { snap: Snapshot; fold?: () => void; close?: () => void; framed?: boolean; list: ReactNode }) {
  const b = useButler()
  const [text, setText] = useDraft('butler')
  const [acct, setAcct] = useState<string | null>(null)
  const log = useRef<HTMLOListElement>(null)
  const accounts = useMemo(() => accountsOf(snap.sections.accounts), [snap.sections.accounts])
  const stick = useRef<ReturnType<typeof stickBottom> | null>(null)
  const n = b?.messages.length ?? 0
  const has = !!b

  useEffect(() => {
    const el = log.current
    if (!el) return
    stick.current = stickBottom(el)
    return () => { stick.current?.stop(); stick.current = null }
  }, [has])
  useEffect(() => { stick.current?.follow() }, [n, b?.partial, b?.busy, b?.asks.length])

  if (!b) return null
  const send = () => {
    const t = text.trim()
    if (!t) return
    setText('')
    if (isCommand(t)) return navigate(`/desk?cmd=${encodeURIComponent(t)}`)
    void b.say(t, 'nest', acct ?? undefined)
  }

  // Escape stops the reply, as in a terminal. It stays in the chat: the phone sheet closes on it.
  const stop = b.busy ? b.stop : undefined
  const onKey = (e: ReactKey<HTMLElement>) => {
    if (e.key !== 'Escape' || !stop || e.nativeEvent.isComposing) return
    e.preventDefault()
    e.stopPropagation()
    void stop()
  }

  const empty = !b.messages.length && !b.busy
  const body = (
    <>
      {list}
      <BriefPin />
      <ol className="rl-log" ref={log} aria-live="polite">
        {b.messages.map((x) => <Msg key={x.seq} m={x} inbox={snap.inbox} />)}
        {b.asks.map((a) => <AskRow key={a.id} a={a} answer={b.answer} />)}
        {b.busy && (
          <li className="rl-msg cr typing">
            <span className="rl-who"><i className="dot" aria-hidden="true" />cr-0w</span>
            <div className="rl-bub">{b.partial ? <Reply text={partialText(b.partial)} /> : <p>…</p>}</div>
          </li>
        )}
      </ol>
      {b.error && <p className="rl-err c-f" role="alert">{b.error}</p>}
      <form className="rl-foot" onSubmit={(e) => { e.preventDefault(); send() }} onKeyDown={onKey}>
        <div className="rl-meta">
          <label>account
            <select value={acct ?? b.account} onChange={(e) => setAcct(e.target.value)}>
              <option value="">auto</option>
              {accounts.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
            </select>
          </label>
          {!framed && <ClearChat clear={b.clear} empty={empty} />}
          {fold && <button type="button" className="bare sm" onClick={fold}>Fold</button>}
          {close && <button type="button" className="rl-close" onClick={close} aria-label="Close the chat" title="Close"><i aria-hidden="true" /></button>}
        </div>
        <div className="rl-in">
          <textarea value={text} rows={rowsOf(text, 4)} placeholder="Talk to CR-0W, or /dispatch…" aria-label="Message CR-0W"
            onChange={(e) => setText(e.target.value)} onKeyDown={enterSubmits} />
          {stop && <button type="button" className="rl-stop" onClick={() => void stop()} title="Stop the reply (Escape)">Stop</button>}
          <button type="submit" disabled={!text.trim()}>Send</button>
        </div>
      </form>
    </>
  )
  if (!framed) return body
  return (
    <section className="hpn hh-chat" aria-label="Chat with CR-0W">
      <div className="hpn-h">Chat with CR-0W<span className="r"><ClearChat clear={b.clear} empty={empty} /></span></div>
      {body}
    </section>
  )
}

