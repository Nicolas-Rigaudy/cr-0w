import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Design } from '../data/inbox'
import type { GateAnswer, GateQuestion, InboxItem } from '../data/types'
import { useSource } from '../data/useData'
import { time } from '../format'
import { ImageViewer } from '../ui/ImageViewer'
import { usePan } from '../ui/usePan'
import type { useBoardPick } from '../ui/boardPick'
import './InboxBoards.css'

// The boards of the Inbox reader (item_381, split out of Inbox.tsx). A crow ask's boards
// show side by side; clicking an image zooms it, selecting a board's card marks the pick
// (item_392), each board takes a comment, and Approve and send in the reader's bar sends it.
// The zoom tabs only move between boards. An answered ask shows its decision.
// A mission design review keeps its letter pick; its image zooms too.

export type BoardPick = ReturnType<typeof useBoardPick>

// url gives a board's image: an ask's file through /api/doc, a mission's through its artifacts.
export function useBoardUrl(r: InboxItem, d: Design, scenario = '') {
  const src = useSource()
  return (l: string) => {
    const f = d.file(l, scenario)
    return !f ? undefined : r.source === 'ask' ? src.docUrl?.(r.id, f) : src.artifact?.(r.mission, f)
  }
}

const name = (d: Design, l: string) => `Option ${l}${d.label(l) ? `, ${d.label(l)}` : ''}`

// ---- crow ask boards ----

interface Decided { letters: string[]; notes?: string[]; other?: string; note?: string; at?: string; surface?: string; delivery?: string }

// decidedOf reads the answer: the one just sent here first, else the ask's own record.
// A row answered with no record loaded yet still reads as answered.
function decidedOf(d: Design, r: InboxItem, q: GateQuestion | undefined, pick: BoardPick | undefined): Decided | undefined {
  const letterOf = (id: string) => d.letters.find((l) => d.choice?.(l) === id)
  const sent = pick?.sent
  const a: GateAnswer | undefined = sent
    ? { picks: sent.cards.picks.map((p) => String(p.option)), notes: sent.cards.picks.map((p) => p.note ?? ''), other: sent.cards.other || undefined, note: sent.cards.note || undefined, at: sent.at, surface: 'nest' }
    : q?.answer
  // A comment stays with its board: "A: comment".
  if (a) return { ...a, letters: a.picks.flatMap((id) => letterOf(id) ?? []), notes: a.picks.flatMap((id, n) => { const l = letterOf(id); const t = a.notes?.[n]?.trim(); return l && t ? [`${l}: ${t}`] : [] }) }
  return r.state !== 'open' ? { letters: [], at: r.answered ?? undefined } : undefined
}

export function BoardStage({ r, d, q, pick, phone }: { r: InboxItem; d: Design; q?: GateQuestion; pick?: BoardPick; phone: boolean }) {
  const [zoom, setZoom] = useState<string>()
  // Until the owner taps a letter the phone shows the recommended board, which loads with the question.
  const [tapped, setSeen] = useState<string>()
  const seen = tapped ?? d.recommend ?? d.letters[0]
  const url = useBoardUrl(r, d)
  const done = decidedOf(d, r, q, pick)
  const multi = !!q?.multi
  const can = !phone && !done && r.state === 'open' && !!pick && !!d.choice
  // PICKED until it is sent; once sent the board reads CHOSEN.
  const mine = (l: string) => { const c = d.choice?.(l); return !done && !!c && !!pick && pick.v.picked.includes(c) }
  const chosen = (l: string) => !!done?.letters.includes(l)
  const select = (l: string) => { const c = d.choice?.(l); if (can && c) pick!.select(c, multi) }
  // The phone shows one board under a letter segment (board-A, panel 5).
  const shown = phone ? [seen] : d.letters
  return (
    <div className={`bstage${phone ? ' ph' : ''}${done ? ' done' : ''}`}>
      {done && <Banner d={d} done={done} />}
      {phone && d.letters.length > 1 && (
        <div className="bseg" role="radiogroup" aria-label="Boards">
          {d.letters.map((l) => (
            <button key={l} type="button" role="radio" aria-checked={l === seen} className={l === seen ? 'on' : ''} onClick={() => setSeen(l)}>
              {l}{chosen(l) && <span aria-label=", chosen"> ✓</span>}
            </button>
          ))}
        </div>
      )}
      <div className={`bgrid n${Math.min(shown.length, 4)}`}>
        {shown.map((l) => {
          const img = url(l)
          const on = mine(l) || chosen(l)
          const dim = !!done && done.letters.length > 0 && !chosen(l)
          const head = (
            <>
              <b className="bl">{l}</b><span className="bt">{d.label(l) ?? `Option ${l}`}</span>
              {l === d.recommend && <span className="btag rec">RECOMMENDED</span>}
              {mine(l) && <span className="btag pk">PICKED</span>}
              {chosen(l) && <span className="btag ch">CHOSEN</span>}
            </>
          )
          return (
            <article key={l} className={`bcard${on ? ' on' : ''}${dim ? ' dim' : ''}${can ? ' can' : ''}`}
              onClick={can ? (e) => { if (!(e.target as HTMLElement).closest('button, input, textarea, a')) select(l) } : undefined}>
              {can
                ? <button type="button" className="bhead" role={multi ? 'checkbox' : 'radio'} aria-checked={mine(l)} disabled={pick!.busy} onClick={() => select(l)}
                    aria-label={`Pick ${name(d, l)}`}>{head}</button>
                : <div className="bhead">{head}</div>}
              <button type="button" className="bimg" onClick={() => setZoom(l)} disabled={!img} aria-label={`Zoom ${name(d, l)}`}>
                {img ? <img src={img} alt="" /> : <span className="sm">No image for this board.</span>}
                {img && <span className="bhint">{phone ? 'Tap to zoom' : 'Click to zoom'}</span>}
              </button>
              {d.note(l) && <p className="bnote">{d.note(l)}</p>}
              {can && <Comment d={d} l={l} pick={pick!} />}
            </article>
          )
        })}
      </div>
      {can && <PickFoot q={q} pick={pick!} />}
      {!done && phone && <p className="bph">Visual picks happen on the laptop. Open this ask there to choose.</p>}
      {done && <p className="bph">Boards stay open to zoom.</p>}
      {zoom && (
        <BoardZoom d={d} url={url} at={zoom} go={setZoom} onClose={() => setZoom(undefined)}
          mark={(l) => mine(l) || chosen(l)} select={can ? select : undefined} pick={can ? pick : undefined} multi={multi} />
      )}
    </div>
  )
}

// The decision of an answered ask: letter, label, time and surface, the note (board-A, panel 4).
function Banner({ d, done }: { d: Design; done: Decided }) {
  const l = done.letters
  const what = l.length ? l.map((x) => `${x}, ${d.label(x) ?? `Option ${x}`}`).join(' + ') : done.other ? 'None of these' : 'Answered'
  const how = [
    done.at && (what === 'Answered' ? time(done.at) : `Answered ${time(done.at)}`),
    done.surface && `from ${done.surface === 'nest' ? 'Nest' : done.surface}`,
  ].filter(Boolean).join(' ')
  const sent = done.delivery === 'sent' ? 'sent to the asking session' : done.delivery === 'kept' ? 'kept for crow ask wait' : ''
  return (
    <div className="bdone" role="status">
      {l.length === 1 && <b className="bl">{l[0]}</b>}
      <div className="bdt">
        <b>{what}</b>
        <span className="sm">{[how, sent].filter(Boolean).join(' · ')}</span>
        {done.notes?.map((t) => <span key={t} className="bq">“{t}”</span>)}
        {done.other && <span className="bq">“{done.other}”</span>}
        {done.note && <span className="bq">“{done.note}”</span>}
      </div>
    </div>
  )
}

// A board's own comment: sent with its pick, or with the general note if left unpicked.
function Comment({ d, l, pick }: { d: Design; l: string; pick: BoardPick }) {
  const c = d.choice?.(l)
  if (!c) return null
  return <input className="inote bcm" placeholder={`Comment on ${l} (optional)`} aria-label={`Comment on ${name(d, l)}`} disabled={pick.busy}
    value={pick.v.notes[c] ?? ''} onChange={(e) => pick.noteFor(c, e.target.value)} />
}

// Under the boards: None of these and a send error. The general note and Approve and send
// sit in the reader's bar.
function PickFoot({ q, pick }: { q?: GateQuestion; pick: BoardPick }) {
  const s = pick.v
  const multi = !!q?.multi
  if (!q?.other && !pick.err) return null
  return (
    <div className="bfoot">
      {q?.other && (
        <div className="bother">
          <button type="button" className={`btn${s.other ? ' p' : ''}`} role={multi ? 'checkbox' : 'radio'} aria-checked={s.other} disabled={pick.busy} onClick={() => pick.other(multi)}>None of these</button>
          {s.other && <input className="inote" placeholder="Your answer" aria-label="Other answer" disabled={pick.busy} value={s.otherText}
            onChange={(e) => pick.otherText(e.target.value)} />}
        </div>
      )}
      {pick.err && <div className="err" role="alert">{pick.err}</div>}
    </div>
  )
}

// One board at a time, full screen: letter tabs and arrows move between boards, Fit and 1:1
// with a drag to pan. While the ask is open the footer selects this board, takes its comment
// and offers Approve and send (item_392).
function BoardZoom({ d, url, at, go, onClose, mark, select, pick, multi }: {
  d: Design; url: (l: string) => string | undefined; at: string; go: (l: string) => void; onClose: () => void
  mark: (l: string) => boolean; select?: (l: string) => void; pick?: BoardPick; multi?: boolean
}) {
  const [one, setOne] = useState(false)
  const pan = usePan(one)
  const n = d.letters.indexOf(at)
  const to = (k: number) => { setOne(false); go(d.letters[(k + d.letters.length) % d.letters.length]) }
  useEffect(() => {
    // Esc closes the zoom only, before the page's own Escape handlers.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose() } }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onClose])
  const img = url(at)
  return createPortal(
    <div className="imgv bz" role="dialog" aria-modal="true" aria-label={`Boards, ${name(d, at)}`}>
      <div className="imgv-bar">
        <button type="button" className="btn imgv-x" onClick={onClose} aria-label="Close">✕</button>
        <div className="bz-tabs" role="tablist" aria-label="Boards">
          {d.letters.map((l) => (
            <button key={l} type="button" role="tab" aria-selected={l === at}
              className={`${l === at ? 'at' : ''}${mark(l) ? ' on' : ''}`}
              onClick={() => { setOne(false); go(l) }} aria-label={`${name(d, l)}${mark(l) ? ', picked' : ''}`}>
              {l}{mark(l) && <span aria-hidden="true"> ✓</span>}
            </button>
          ))}
        </div>
        <span className="imgv-sp" />
        <span className="imgv-seg" role="radiogroup" aria-label="Image size">
          <button type="button" role="radio" aria-checked={!one} className={one ? '' : 'on'} onClick={() => setOne(false)}>Fit</button>
          <button type="button" role="radio" aria-checked={one} className={one ? 'on' : ''} onClick={() => setOne(true)}>1:1</button>
        </span>
      </div>
      <div className="bz-c">
        <div className={`imgv-c${one ? ' one' : ''}`} {...pan}>
          {img ? <img src={img} alt={name(d, at)} draggable={false} onClick={one ? undefined : () => setOne(true)} /> : <span className="sm">No image for this board.</span>}
        </div>
        {d.letters.length > 1 && <>
          <button type="button" className="btn bz-nav prev" aria-label="Previous board" onClick={() => to(n - 1)}>‹</button>
          <button type="button" className="btn bz-nav next" aria-label="Next board" onClick={() => to(n + 1)}>›</button>
        </>}
      </div>
      <div className="bz-foot">
        <b className="bl">{at}</b>
        <span className="bz-t"><b>{d.label(at) ?? `Option ${at}`}</b>{at === d.recommend && <span className="btag rec">RECOMMENDED</span>}{d.note(at) && <span className="sm">{d.note(at)}</span>}</span>
        <span className="num bz-n">{n + 1} / {d.letters.length}</span>
      </div>
      {pick && select && (
        <div className="bz-pick">
          <button type="button" className={`btn${mark(at) ? ' on' : ''}`} role={multi ? 'checkbox' : 'radio'} aria-checked={mark(at)} disabled={pick.busy}
            onClick={() => select(at)}>{mark(at) ? `✓ ${at} picked` : `Pick ${at}`}</button>
          <Comment d={d} l={at} pick={pick} />
          <button type="button" className="btn p" disabled={pick.busy || !pick.ready} aria-busy={pick.busy}
            onClick={() => void pick.approve()}>{pick.busy ? 'Sending…' : 'Approve and send'}</button>
        </div>
      )}
    </div>,
    document.body,
  )
}

// ---- mission design review (item_211): one option at a time, the letter is the pick ----

// Zoom opens the board full screen: fit first, 1:1 with a drag to pan (owner, 04/12).
export function Stage({ r, d, on, go }: { r: InboxItem; d: Design; on: string; go: (l: string) => void }) {
  const [zoom, setZoom] = useState(false)
  const [scenario, setScenario] = useState(d.scenarios[0] ?? '')
  const url = useBoardUrl(r, d, scenario)
  const img = url(on)
  return (
    <div className="stage">
      {zoom && img && <ImageViewer src={img} name={name(d, on)} onClose={() => setZoom(false)} />}
      <button type="button" className="shot" onClick={() => setZoom(true)} disabled={!img} aria-label={`Zoom option ${on}${scenario ? `, ${scenario}` : ''}`}>
        {img ? <img src={img} alt="" /> : <span className="sm">No image for this option.</span>}
        <b className="lt">{on}</b>
        <span className="hint lp">Click to zoom</span>
      </button>
      {d.label(on) && (
        <div className="cap">
          <b>{on} · {d.label(on)}</b>{on === d.recommend && <span className="tag">recommended</span>}
          {d.note(on) && <span className="sm">{d.note(on)}</span>}
        </div>
      )}
      <div className="side">
        <div className="thumbs" role="radiogroup" aria-label="Options">
          {d.letters.map((l) => (
            <button key={l} type="button" role="radio" aria-checked={l === on} className={`thumb${l === on ? ' on' : ''}`} onClick={() => go(l)}>
              {url(l) && <img src={url(l)} alt="" />}<b>{l}</b>
            </button>
          ))}
          <span className="hint ph">tap image to zoom</span>
        </div>
        {d.scenarios.length > 1 && (
          <>
            <h3 className="sh">Scenario</h3>
            <div className="scen">
              {d.scenarios.map((s, n) => (
                <button key={s} type="button" aria-pressed={s === scenario} className={`kind${s === scenario ? ' on' : ''}`} onClick={() => setScenario(s)}>
                  <span className="num">{n + 1}</span><span>{s || 'default'}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export function GStage({ r, d, on, go, phone }: { r: InboxItem; d: Design; on: string; go: (l: string) => void; phone: boolean }) {
  const [zoom, setZoom] = useState(false)
  const [scenario, setScenario] = useState(d.scenarios[0] ?? '')
  const url = useBoardUrl(r, d, scenario)
  const img = url(on)
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : 'Default')
  return (
    <div className="gstage">
      {zoom && img && <ImageViewer src={img} name={name(d, on)} onClose={() => setZoom(false)} />}
      {d.scenarios.length > 1 && (
        <div className="scw">
          <span className="lb num">scenario</span>
          <div className="seg" role="group" aria-label="Scenario">
            {d.scenarios.map((s, n) => (
              <button key={s} type="button" aria-pressed={s === scenario} className={s === scenario ? 'on' : ''} onClick={() => setScenario(s)}>{n + 1} {cap(s)}</button>
            ))}
          </div>
        </div>
      )}
      <button type="button" className="shot" onClick={() => setZoom(true)} disabled={!img} aria-label={`Zoom option ${on}${scenario ? `, ${scenario}` : ''}`}>
        {img ? <img src={img} alt="" /> : <span className="sm">No image for this option.</span>}
        <b className="lt">{on}</b>
        <span className="hint num">{phone ? 'tap to zoom' : 'click to zoom'}</span>
      </button>
      <div className="thumbs" role="radiogroup" aria-label="Options">
        {d.letters.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={l === on} className={`thumb${l === on ? ' on' : ''}`} onClick={() => go(l)}>
            <span className="th num"><b>{l}</b>{!phone && d.label(l) && <span className="tl">{d.label(l)}</span>}</span>
            {!phone && url(l) && <img src={url(l)} alt="" />}
          </button>
        ))}
      </div>
      <div className="cap">
        <b>{on}{d.label(on) ? `, ${d.label(on)}` : ''}</b>{on === d.recommend && <span className="rec">RECOMMENDED</span>}
        {d.note(on) && <span className="sm">{d.note(on)}</span>}
      </div>
    </div>
  )
}
