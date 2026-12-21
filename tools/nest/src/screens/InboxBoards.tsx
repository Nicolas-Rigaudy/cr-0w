import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Design } from '../data/inbox'
import type { GateAnswer, GateQuestion, InboxItem } from '../data/types'
import { useSource } from '../data/useData'
import { time } from '../format'
import { ImageViewer } from '../ui/ImageViewer'
import { useFreeZoom } from '../ui/useFreeZoom'
import type { useBoardPick } from '../ui/boardPick'
import './InboxBoards.css'

// The boards of the Inbox reader (item_381, split out of Inbox.tsx). A crow ask's boards
// show side by side; clicking an image zooms it, selecting a board's card marks the pick
// (item_392), each board takes a comment, and Approve in the reader's bar sends it.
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

interface Decided { letters: string[]; plain?: string[]; notes?: string[]; other?: string; note?: string; at?: string; surface?: string; delivery?: string }

// decidedOf reads the answer: the one just sent here first, else the ask's own record.
// A row answered with no record loaded yet still reads as answered.
function decidedOf(d: Design, r: InboxItem, q: GateQuestion | undefined, pick: BoardPick | undefined): Decided | undefined {
  const letterOf = (id: string) => d.letters.find((l) => d.choice?.(l) === id)
  const sent = pick?.sent
  const a: GateAnswer | undefined = sent
    ? { picks: sent.cards.picks.map((p) => String(p.option)), notes: sent.cards.picks.map((p) => p.note ?? ''), other: sent.cards.other || undefined, note: sent.cards.note || undefined, at: sent.at, surface: 'nest' }
    : q?.answer
  // A comment stays with its board: "A: comment".
  // A plain option (no image, item_487) reads by its label.
  const plain = (ids: string[]) => ids.flatMap((id) => d.extra?.find((c) => c.id === id)?.label ?? [])
  if (a) return { ...a, letters: a.picks.flatMap((id) => letterOf(id) ?? []), plain: plain(a.picks), notes: a.picks.flatMap((id, n) => { const l = letterOf(id); const t = a.notes?.[n]?.trim(); return l && t ? [`${l}: ${t}`] : [] }) }
  return r.state !== 'open' ? { letters: [], at: r.answered ?? undefined } : undefined
}

// typing: arrows and other keys are left alone while the owner types.
const typing = (t: EventTarget | null) => typeof HTMLElement !== 'undefined' && t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

// arrowOf: the step of a key, Left -1 and Right +1, none with a modifier or while typing.
export const arrowOf = (e: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'target'>): 1 | -1 | undefined =>
  (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || typing(e.target) ? undefined
    : e.key === 'ArrowRight' ? 1 : -1
// stepOf: the board k steps from at, wrapping at both ends.
export const stepOf = (letters: string[], at: string, k: number) => {
  const n = letters.indexOf(at)
  return letters[(n + k + letters.length) % letters.length]
}

// useArrows: Left and Right step through the options (owner exception to the no-keybind rule,
// item_393). The pop-up listens in capture and stops the key, so the viewer under it does not move too.
function useArrows(on: boolean, step: (k: 1 | -1) => void, capture = false) {
  useEffect(() => {
    if (!on) return
    const key = (e: KeyboardEvent) => {
      const k = arrowOf(e)
      if (!k) return
      e.preventDefault()
      if (capture) e.stopImmediatePropagation()
      step(k)
    }
    window.addEventListener('keydown', key, capture)
    return () => window.removeEventListener('keydown', key, capture)
  })
}

// The ask viewer (item_395, layout 393-A): tabs Report and Questions. Questions shows one option
// big on the stage with a filmstrip under it; a click on a frame selects it (the item_392 pick),
// the arrows and ‹ › only move. A click on the stage image opens the pop-up. The answer bar
// (the option's comment, then the reader's note, summary and Approve) stays in view.
// Reports uses the same shell without the bar.
export function BoardStage({ r, d, q, qs, pick, phone, report, bar }: {
  r: InboxItem; d: Design; q?: GateQuestion; qs?: GateQuestion[]; pick?: BoardPick; phone: boolean
  report?: ReactNode; bar?: ReactNode
}) {
  const [tab, setTab] = useState<'report' | 'questions'>('questions')
  const [zoom, setZoom] = useState(false)
  // The stage opens on the recommended option, which loads with the question.
  const [moved, setAt] = useState<string>()
  const at = moved ?? d.recommend ?? d.letters[0]
  const url = useBoardUrl(r, d)
  const done = decidedOf(d, r, q, pick)
  const multi = !!q?.multi
  const can = !done && r.state === 'open' && !!pick && !!d.choice
  // PICKED until it is sent; once sent the option reads CHOSEN.
  const mine = (l: string) => { const c = d.choice?.(l); return !done && !!c && !!pick && pick.v.picked.includes(c) }
  const chosen = (l: string) => !!done?.letters.includes(l)
  const select = (l: string) => { const c = d.choice?.(l); if (can && c) pick!.select(c, multi) }
  const n = d.letters.indexOf(at)
  const step = (k: number) => setAt(stepOf(d.letters, at, k))
  const questions = tab === 'questions' || !report
  useArrows(questions && !zoom && d.letters.length > 1, step)
  const img = url(at)
  const noted = (l: string) => { const c = d.choice?.(l); return !!c && !!pick?.v.notes[c]?.trim() }
  const many = (qs?.length ?? 0) > 1
  return (
    <div className={`bstage av${phone ? ' ph' : ''}${done ? ' done' : ''}`}>
      {report && (
        <div className="av-tabs" role="tablist" aria-label="Ask">
          <button type="button" role="tab" aria-selected={!questions} className={questions ? '' : 'on'} onClick={() => setTab('report')}>Report</button>
          <button type="button" role="tab" aria-selected={questions} className={questions ? 'on' : ''} onClick={() => setTab('questions')}>
            Questions<span className="n num">{qs?.length || 1}</span>
          </button>
        </div>
      )}
      {!questions ? <div className="av-report">{report}</div> : <>
        {many && (
          <div className="av-chips" aria-label="Questions">
            {qs!.map((x, k) => (
              <span key={x.id} className={`av-chip${x.id === q?.id ? ' on' : ''}`}><b className="num">{k + 1}</b>{x.text.split(/[:?]/)[0]}</span>
            ))}
          </div>
        )}
        {done && <Banner d={d} done={done} />}
        <div className="av-stage">
          <button type="button" className="av-img" onClick={() => setZoom(true)} disabled={!img} aria-label={`Zoom ${name(d, at)}`}>
            {img ? <img src={img} alt="" /> : <span className="sm">No image for this option.</span>}
            {img && <span className="bhint">{phone ? 'Tap to zoom' : 'Click to zoom'}</span>}
          </button>
          {d.letters.length > 1 && <>
            <button type="button" className="btn av-nav prev" aria-label="Previous option" onClick={() => step(-1)}>‹</button>
            <button type="button" className="btn av-nav next" aria-label="Next option" onClick={() => step(1)}>›</button>
          </>}
          <span className="av-cap">
            <b className={`bl${mine(at) || chosen(at) ? ' on' : ''}`}>{at}</b>
            <span className="bt">{d.label(at) ?? `Option ${at}`}</span>
            {at === d.recommend && <span className="btag rec">RECOMMENDED</span>}
            <span className="num av-n">{n + 1} / {d.letters.length}</span>
          </span>
        </div>
        {d.note(at) && <p className="bnote av-note">{d.note(at)}</p>}
        <div className={`av-film n${Math.min(d.letters.length, 6)}`} role={can ? (multi ? 'group' : 'radiogroup') : 'tablist'} aria-label="Options">
          {d.letters.map((l) => {
            const on = mine(l) || chosen(l)
            const dim = !!done && done.letters.length > 0 && !chosen(l)
            // The cap carries RECOMMENDED and the frame's highlight shows the pick, so a frame
            // keeps one line and the filmstrip stays low.
            const sub = noted(l) ? '1 comment' : ''
            return (
              <button key={l} type="button" className={`av-th${l === at ? ' at' : ''}${on ? ' on' : ''}${dim ? ' dim' : ''}`}
                {...(can ? { role: multi ? 'checkbox' : 'radio', 'aria-checked': mine(l) } : { role: 'tab', 'aria-selected': l === at })}
                disabled={pick?.busy} aria-label={`${can ? 'Pick ' : ''}${name(d, l)}`}
                onClick={() => { setAt(l); select(l) }}>
                {url(l) ? <img src={url(l)} alt="" /> : <span className="av-ni" />}
                <span className="r"><b className={`bl${on ? ' on' : ''}`}>{l}</b><span className="bt">{d.label(l) ?? `Option ${l}`}</span></span>
                {sub && <span className="av-cm num">{sub}</span>}
              </button>
            )
          })}
        </div>
        {/* Why each option could be right, side by side with the recommendation (item_469). */}
        {d.letters.some((l) => d.note(l)) && <ol className="av-why" aria-label="Why each option">
          {d.letters.map((l) => <li key={l} className={l === at ? 'at' : ''}>
            <b className="bl">{l}</b><span className="f1"><b>{d.label(l) ?? `Option ${l}`}</b>{d.note(l) && <span className="sm"> {d.note(l)}</span>}</span>
            {l === d.recommend && <span className="btag rec">RECOMMENDED</span>}
          </li>)}
        </ol>}
        {pick?.err && <div className="err" role="alert">{pick.err}</div>}
      </>}
      {(bar || (can && questions && (q?.other || d.choice?.(at)))) && (
        <div className="foot av-bar">
          {can && questions && (q?.other || d.choice?.(at)) && (
            <div className="av-row">
              {d.extra?.map((c) => {
                const on = pick!.v.picked.includes(c.id)
                return <button key={c.id} type="button" className={`btn${on ? ' p' : ''}`} role={multi ? 'checkbox' : 'radio'} aria-checked={on}
                  disabled={pick!.busy} onClick={() => pick!.select(c.id, multi)}>{c.label}</button>
              })}
              {q?.other && (
                <button type="button" className={`btn${pick!.v.other ? ' p' : ''}`} role={multi ? 'checkbox' : 'radio'} aria-checked={pick!.v.other}
                  disabled={pick!.busy} onClick={() => pick!.other(multi)}>None of these</button>
              )}
              {pick!.v.other
                ? <input className="inote" placeholder="Your answer" aria-label="Other answer" disabled={pick!.busy} value={pick!.v.otherText}
                    onChange={(e) => pick!.otherText(e.target.value)} />
                : <Comment d={d} l={at} pick={pick!} />}
            </div>
          )}
          {bar}
        </div>
      )}
      {zoom && (
        <BoardZoom d={d} url={url} at={at} go={setAt} onClose={() => setZoom(false)}
          mark={(l) => mine(l) || chosen(l)} select={can ? select : undefined} pick={can ? pick : undefined} multi={multi} />
      )}
    </div>
  )
}

// The decision of an answered ask: letter, label, time and surface, the note (board-A, panel 4).
function Banner({ d, done }: { d: Design; done: Decided }) {
  const l = done.letters
  const named = [...l.map((x) => `${x}, ${d.label(x) ?? `Option ${x}`}`), ...(done.plain ?? [])]
  const what = named.length ? named.join(' + ') : done.other ? 'None of these' : 'Answered'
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

// The pop-up: one option over the page. The wheel or a pinch zooms around the pointer to any
// level, a drag pans, Reset returns to fit (item_395, no Fit / 1:1). Letter tabs, ‹ › and the
// arrow keys move between options; Esc closes. While the ask is open the footer selects this
// option, takes its comment and offers Approve (item_392).
function BoardZoom({ d, url, at, go, onClose, mark, select, pick, multi }: {
  d: Design; url: (l: string) => string | undefined; at: string; go: (l: string) => void; onClose: () => void
  mark: (l: string) => boolean; select?: (l: string) => void; pick?: BoardPick; multi?: boolean
}) {
  const img = url(at)
  const z = useFreeZoom(img)
  const n = d.letters.indexOf(at)
  const to = (k: number) => go(d.letters[(k + d.letters.length) % d.letters.length])
  useEffect(() => {
    // Esc closes the pop-up only, before the page's own Escape handlers.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose() } }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onClose])
  useArrows(d.letters.length > 1, (k) => to(n + k), true)
  return createPortal(
    <>
    <div className="imgv-scrim" onClick={onClose} aria-hidden="true" />
    <div className="imgv bz" role="dialog" aria-modal="true" aria-label={`Options, ${name(d, at)}`}>
      <div className="imgv-bar">
        <button type="button" className="btn imgv-x" onClick={onClose} aria-label="Close">✕</button>
        <div className="bz-tabs" role="tablist" aria-label="Options">
          {d.letters.map((l) => (
            <button key={l} type="button" role="tab" aria-selected={l === at}
              className={`${l === at ? 'at' : ''}${mark(l) ? ' on' : ''}`}
              onClick={() => go(l)} aria-label={`${name(d, l)}${mark(l) ? ', picked' : ''}`}>{l}</button>
          ))}
        </div>
        <span className="imgv-sp" />
        <span className="bz-zoom" role="group" aria-label="Zoom">
          <button type="button" className="btn" aria-label="Zoom out" onClick={z.zoomOut}>−</button>
          <span className="num bz-pct" aria-live="polite">{z.pct ?? '–'}%</span>
          <button type="button" className="btn" aria-label="Zoom in" onClick={z.zoomIn}>+</button>
          <button type="button" className="btn bz-reset" onClick={z.reset} disabled={z.pct === z.fitPct}>Reset</button>
        </span>
      </div>
      <div className="bz-c">
        <div className="bz-box" ref={z.box} {...z.handlers}>
          {img ? <img key={img} src={img} alt={name(d, at)} draggable={false} onLoad={z.onLoad} style={z.style} /> : <span className="sm">No image for this option.</span>}
        </div>
        {d.letters.length > 1 && <>
          <button type="button" className="btn bz-nav prev" aria-label="Previous option" onClick={() => to(n - 1)}>‹</button>
          <button type="button" className="btn bz-nav next" aria-label="Next option" onClick={() => to(n + 1)}>›</button>
        </>}
      </div>
      <div className="bz-foot">
        <b className={`bl${mark(at) ? ' on' : ''}`}>{at}</b>
        <span className="bz-t"><b>{d.label(at) ?? `Option ${at}`}</b>{at === d.recommend && <span className="btag rec">RECOMMENDED</span>}{d.note(at) && <span className="sm">{d.note(at)}</span>}</span>
        <span className="num bz-n">{n + 1} / {d.letters.length}</span>
      </div>
      {pick && select && (
        <div className="bz-pick">
          <button type="button" className={`btn${mark(at) ? ' on' : ''}`} role={multi ? 'checkbox' : 'radio'} aria-checked={mark(at)} disabled={pick.busy}
            onClick={() => select(at)}>Pick {at}</button>
          <Comment d={d} l={at} pick={pick} />
          <button type="button" className="btn p" disabled={pick.busy || !pick.ready} aria-busy={pick.busy}
            onClick={() => void pick.approve()}>{pick.busy ? 'Sending…' : 'Approve'}</button>
        </div>
      )}
    </div>
    </>,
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
