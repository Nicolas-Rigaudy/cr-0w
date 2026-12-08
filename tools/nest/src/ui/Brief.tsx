import { createContext, createElement, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { awayCounts, awayLine, type BriefApi, type BriefCard, type Receipt } from '../data/brief'
import { useSource, type Snapshot } from '../data/useData'
import { time } from '../format'
import { RailHead } from '../hero/RailHead'
import { useHero } from './ButlerSheet'
import { Reply } from './Reply'

// Brief card (item_365, placement C "sheet over Home"): on arrival the droid says what ran while
// the owner was away, over Home, with the brief and today's daily draft. "Keep in chat" closes the
// sheet and leaves a pin at the top of the chat; "Done for today" closes both until tomorrow's brief.

const POLL_MS = 60_000
const KEPT = 'nest.brief.kept' // sessionStorage: the brief `at` the owner kept in chat this visit

export interface Brief {
  card: BriefCard | null
  open: boolean
  error: string
  setOpen(open: boolean): void
  keep(): void
  done(): Promise<void>
  save(name: string, text: string): Promise<void>
  approve(name: string): Promise<void>
}

// Styling candidate for the owner's pick; the kept one replaces this.

const kept = () => { try { return sessionStorage.getItem(KEPT) ?? '' } catch { return '' } }

function useBriefState(api: BriefApi | undefined): Brief | null {
  const [card, setCard] = useState<BriefCard | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const first = useRef(true)

  const load = useCallback(async () => {
    if (!api) return
    try {
      const c = await api.get()
      setCard(c)
      setError('')
      // Arrival: the sheet opens once per visit for a brief the owner has not kept or closed.
      if (first.current && c.show && c.brief && kept() !== c.brief.at) setOpen(true)
      first.current = false
    } catch (e) {
      setError((e as Error).message)
    }
  }, [api])

  useEffect(() => {
    if (!api) return
    void load()
    const t = setInterval(() => { if (!document.hidden) void load() }, POLL_MS)
    return () => clearInterval(t)
  }, [api, load])

  if (!api) return null
  const run = async (f: () => Promise<unknown>) => {
    try { await f(); setError('') } catch (e) { setError((e as Error).message) }
    await load()
  }
  return {
    card, open, error, setOpen,
    keep: () => {
      try { if (card?.brief) sessionStorage.setItem(KEPT, card.brief.at) } catch { /* private mode */ }
      setOpen(false)
    },
    done: async () => {
      const at = card?.brief?.at
      if (!at) return
      setOpen(false)
      await run(() => api.done(at))
    },
    save: (name, text) => run(() => api.save(name, text)),
    approve: (name) => run(() => api.approve(name)),
  }
}

const BriefContext = createContext<Brief | null>(null)

// The sheet and the chat pin share one poller.
export function BriefProvider({ children }: { children: ReactNode }) {
  const b = useBriefState(useSource().brief)
  return createElement(BriefContext.Provider, { value: b }, children)
}

export const useBrief = () => useContext(BriefContext)

// The sheet shows the title in its own header.
export const dropTitle = (t: string) => t.replace(/^\s*# [^\n]*\n+/, '')

// Failures first, then newest first (the API order).
export const awayOrder = (away: Receipt[]) =>
  away.map((r, i) => [r, i] as const).sort(([a, i], [b, j]) => Number(b.result === 'failed') - Number(a.result === 'failed') || i - j).map(([r]) => r)

// Result tags (design system C-01): state colour plus a text label.
const RESULT: Record<string, [string, string]> = { ok: ['d', 'DONE'], failed: ['f', 'FAIL'], skipped: ['q', 'SKIP'], missed: ['o', 'MISS'] }
const resultTag = (r: string) => RESULT[r] ?? ['q', r.toUpperCase().slice(0, 4)]
const STATUS: Record<string, string> = { draft: 'n', approved: 'd', posted: 'q' }

function Away({ away }: { away: Receipt[] }) {
  if (!away.length) return null
  return (
    <section className="bf-sec bf-away" aria-label="Runs while you were away">
      <div className="bf-sh">While you were away <span className="bf-n">{away.length}</span></div>
      <ul className="bf-rows">
        {awayOrder(away).map((r, i) => {
          const [st, label] = resultTag(r.result)
          return (
            <li key={i} className={`bf-row r-${r.result}`}>
              <span className={`bf-tag t-${st}`}>{label}</span>
              <span className="bf-tt"><b>{r.job}</b>{r.summary && <span>{r.summary}</span>}</span>
              <span className="bf-tm">{time(r.ended)}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// Away window as a C-10 track: one dashed lane per job, a block per run, an hour axis, the now line.
export function trackOf(away: Receipt[], since: string, now: Date) {
  const t0 = new Date(since).getTime(), t1 = now.getTime()
  const span = Math.max(1, t1 - t0)
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - t0) / span) * 100))
  const jobs: string[] = []
  for (const r of away) if (!jobs.includes(r.job)) jobs.push(r.job)
  const lanes = jobs.map((job) => ({
    job,
    runs: away.filter((r) => r.job === job).map((r) => {
      const end = new Date(r.ended).getTime()
      const start = r.started ? new Date(r.started).getTime() : end
      return { r, left: pct(start), width: Math.max(pct(end) - pct(start), 0) }
    }),
  }))
  const step = span > 18 * 3600e3 ? 6 : span > 8 * 3600e3 ? 3 : 1
  const ticks: { left: number; label: string }[] = []
  const first = new Date(t0); first.setMinutes(0, 0, 0); first.setHours(first.getHours() + 1)
  for (let t = first.getTime(); t < t1; t += 3600e3) {
    const d = new Date(t)
    // the last tick keeps clear of the "now" label
    if (d.getHours() % step === 0 && pct(t) < 88) ticks.push({ left: pct(t), label: time(d) })
  }
  return { lanes, ticks }
}

function Track({ c }: { c: BriefCard }) {
  const now = useSource().now()
  if (!c.away.length) return null
  const { lanes, ticks } = trackOf(c.away, c.since, now)
  return (
    <section className="bf-sec bf-track" aria-label="Runs while you were away, on a time line">
      <div className="bf-sh">Since {time(c.since)} <span className="bf-n">{c.away.length}</span></div>
      <div className="bf-lanes">
        {lanes.map((l) => (
          <div key={l.job} className="bf-lane">
            <span className="bf-lj">{l.job}</span>
            <div className="bf-lt">
              {l.runs.map(({ r, left, width }, i) => (
                <i key={i} className={`bf-blk t-${resultTag(r.result)[0]}`} style={{ left: width ? `${left}%` : `calc(${left}% - 8px)`, width: `max(8px, ${width}%)` }}
                  title={`${r.job} ${r.result} ${time(r.ended)}${r.summary ? `: ${r.summary}` : ''}`} />
              ))}
            </div>
          </div>
        ))}
        <div className="bf-axis" aria-hidden="true">
          <span className="bf-lj" />
          <div className="bf-lt">
            {ticks.map((t) => <span key={t.label} style={{ left: `${t.left}%` }}>{t.label}</span>)}
            <span className="bf-now">now</span>
          </div>
        </div>
      </div>
    </section>
  )
}

function Daily({ b }: { b: Brief }) {
  const d = b.card?.daily
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState('')
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!d) return null
  const draft = d.status === 'draft'
  const act = async (f: () => Promise<void>) => { setBusy(true); try { await f() } finally { setBusy(false) } }
  return (
    <section className="bf-sec bf-daily" aria-label="Daily draft">
      <div className="bf-sh">Daily draft <span className={`bf-tag t-${STATUS[d.status] ?? 'q'}`}>{d.status.toUpperCase()}</span>
        {d.at && <span className="bf-tm">{time(d.at)}</span>}</div>
      {edit ? (
        <textarea className="bf-edit" value={text} rows={Math.min(18, text.split('\n').length + 2)} aria-label="Edit the daily draft"
          onChange={(e) => setText(e.target.value)} />
      ) : <div className="bf-well bf-md"><Reply text={d.text} /></div>}
      {draft && (
        <div className="bf-btns">
          {edit ? (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => setEdit(false)}>Cancel</button>
              <button type="button" className="btn p" disabled={busy || !text.trim()}
                onClick={() => void act(async () => { await b.save(d.name, text); setEdit(false) })}>Save</button>
            </>
          ) : (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => { setText(d.text); setEdit(true); setArmed(false) }}>Edit</button>
              <button type="button" className={`btn${armed ? ' xx' : ''}`} disabled={busy}
                title="Posts this exact text from a hub session"
                onClick={() => { if (!armed) return setArmed(true); void act(() => b.approve(d.name)) }}>
                {armed ? 'Post it now?' : 'Approve and post'}
              </button>
            </>
          )}
        </div>
      )}
      {d.status === 'approved' && <p className="bf-note">Approved. A hub session is posting it.</p>}
    </section>
  )
}

const code = (iso: string) => { const d = new Date(iso); return `BR-${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}` }

// The sheet over Home on arrival.
export function BriefSheet({ snap }: { snap: Snapshot }) {
  const b = useBrief()
  const m = useHero(snap)
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const open = !!b?.open && !!b.card?.brief
  const keep = b?.keep

  useEffect(() => {
    if (!open || !keep) return
    box.current?.focus()
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') keep() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [open, keep])

  if (!b || !open || !b.card?.brief) return null
  const c = b.card
  const brief = c.brief!
  return (
    <>
      <div className="scrim" onClick={b.keep} aria-hidden="true" />
      <div ref={box} tabIndex={-1} className="sheet bf-sheet" data-serial={code(brief.at)} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="grab" aria-hidden="true" />
        <header className="bf-ph">
          <h2 id={id}>{brief.title || 'Brief'}</h2>
          <span className="bf-code">{code(brief.at)}</span>
          <span className="bf-r">Prepared <b>{time(brief.at)}</b></span>
        </header>
        <div className="bf-body">
          <div className="bf-msg">
            <span className={`bs-head m-${m.mood}`}>
              <i className="dia" aria-hidden="true" />
              <RailHead mood={m.mood} working={m.projects.some((p) => p.state === 'working')} asks={m.asks} />
            </span>
            <p className="bf-say"><b>CR-0W</b> {awayLine(c)}</p>
          </div>
          <div className="bf-side">
            <Track c={c} />
            <section className="bf-sec bf-brief" aria-label="Brief">
              <div className="bf-sh">Brief</div>
              <div className="bf-md"><Reply text={dropTitle(brief.text)} /></div>
            </section>
          </div>
          <Away away={c.away} />
          <Daily b={b} />
          {b.error && <p className="err" role="alert">{b.error}</p>}
        </div>
        <footer className="bf-btns bf-foot">
          <button type="button" className="btn" onClick={b.keep}>Keep in chat</button>
          <button type="button" className="btn p" onClick={() => void b.done()}>Done for today</button>
        </footer>
      </div>
    </>
  )
}

// Pinned above the chat log while today's brief is not done.
export function BriefPin() {
  const b = useBrief()
  if (!b?.card?.show || !b.card.brief || b.open) return null
  return (
    <div className="bf-pin">
      <button type="button" className="bare bf-pin-open" onClick={() => b.setOpen(true)} title="Open the brief">
        <span className={`bf-tag t-${awayCounts(b.card.away).failed ? 'f' : 'n'}`}>BRIEF</span>
        <span>{b.card.brief.title || 'Brief'}. {awayLine(b.card)}</span>
      </button>
      <button type="button" className="bare bf-pin-x" onClick={() => void b.done()} aria-label="Done for today" title="Done for today">×</button>
    </div>
  )
}
