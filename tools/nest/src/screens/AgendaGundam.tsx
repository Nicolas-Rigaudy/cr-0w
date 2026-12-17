// Agenda in gundam (item_304, design-system/agenda). Laptop is the week grid on the left with the
// next meeting and the due list on the right. Phone is a day strip over one day's timeline; a
// meeting opens as a page with ‹ Agenda and a sticky Prep session bar.
import { useEffect, useState } from 'react'
import { countsOf, dueTag, dueWhy, hhmm, hoursOf, prepPrompt, type AgendaData, type AgendaDay, type Due, type Meeting } from '../data/agenda'
import type { Snapshot } from '../data/useData'
import { date, fmt, weekday } from '../format'
import { useKeepQuery, useQuery } from '../router'
import { Sep } from '../ui/Sep'
import { Sheet } from '../ui/Sheet'
import { LAPTOP, useMedia } from '../ui/useMedia'
import { useAgenda, type G } from './Agenda'

const RH_LP = 46
const RH_PH = 42
const pad = (n: number) => String(n).padStart(2, '0')
const dayLabel = (d: AgendaDay) => `${weekday(d.date)} ${pad(d.date.getDate())}`
const dayOf = (a: AgendaData, m: Meeting) => a.days.find((d) => d.key === m.day)!
const mins = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${pad(n % 60)}` : ''}`)
const span = (m: Meeting) => `${hhmm(m.from)} to ${hhmm(m.to)}`
const where = (d: AgendaDay) => [date(d.date), ...d.allDay].join(', ')
const mon = new Intl.DateTimeFormat('en-GB', { month: 'short' })

const T = ({ tag, tone }: { tag: string; tone: string }) => <span className="og-tag" data-tone={tone}>{tag}</span>

// When the meeting is, seen from now: "in 50 min" today, the day otherwise.
function whenOf(a: AgendaData, m: Meeting): string {
  const d = dayOf(a, m)
  if (m.state === 'done') return 'done'
  if (m.state === 'now') return 'now'
  return d.today ? `in ${mins(m.from - a.now)}` : dayLabel(d)
}

function weekRange(a: AgendaData): string {
  const f = a.days[0]?.date, l = a.days[a.days.length - 1]?.date
  if (!f || !l) return `Week ${a.week}`
  const m0 = fmt(mon, f), m1 = fmt(mon, l)
  return `Week ${a.week}, ${pad(f.getDate())}${m0 === m1 ? '' : ` ${m0}`} to ${pad(l.getDate())} ${m1}`
}

function useMenu(k: string | undefined) {
  const [menu, setMenu] = useState(false)
  useEffect(() => { setMenu(false) }, [k])
  return [menu, setMenu] as const
}

function More({ g, m }: { g: G; m: Meeting }) {
  const [menu, setMenu] = useMenu(m.key)
  const copy = (s: string) => () => { void navigator.clipboard?.writeText(s); setMenu(false) }
  const items: Array<[string, () => void]> = [
    ['Copy title', copy(m.title)],
    ['Copy prep prompt', copy(prepPrompt(m, date(dayOf(g.a, m).date)))],
  ]
  return (
    <span className="og-mw">
      <button type="button" className="btn og-more" aria-label={`More on ${m.title}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
      {menu && <div className="og-menu" role="menu">{items.map(([t, f]) => <button key={t} type="button" role="menuitem" onClick={f}>{t}</button>)}</div>}
    </span>
  )
}

function Facts({ g, m }: { g: G; m: Meeting }) {
  const rows: Array<[string, string, boolean?]> = [
    ['day', where(dayOf(g.a, m))],
    ['length', mins(m.to - m.from), true],
    ...(m.with?.length ? [['with', m.with.join(', ')] as [string, string]] : []),
    ...(m.calendar ? [['calendar', m.calendar] as [string, string]] : []),
  ]
  return (
    <>
      <dl className="ag-kv">{rows.map(([k, v, num]) => <div key={k}><dt>{k}</dt><dd className={num ? 'num' : undefined}>{v}</dd></div>)}</dl>
      {m.prep?.length ? (
        <div className="og-well ag-prep">
          <span className="k">prep</span>
          {m.prep.map((p) => <div key={p.text} className="ag-pi"><T tag={p.done ? 'DONE' : 'TODO'} tone={p.done ? 'd' : 'n'} /><span>{p.text}</span></div>)}
        </div>
      ) : null}
    </>
  )
}

function Block({ g, m, h0, rh, phone, onOpen }: { g: G; m: Meeting; h0: number; rh: number; phone?: boolean; onOpen: (m: Meeting) => void }) {
  const top = ((m.from - h0 * 60) / 60) * rh
  const height = Math.max(((m.to - m.from) / 60) * rh - 2, phone ? 26 : 20)
  const on = !phone && g.picked?.key === m.key
  const cls = ['ag-b', m.state === 'done' && 'd', (m.state === 'next' || m.state === 'now') && 'nx', on && 'on'].filter(Boolean).join(' ')
  return (
    <button type="button" className={cls} style={{ top, height }} aria-current={on || undefined} title={`${span(m)} ${m.title}`} onClick={() => onOpen(m)}>
      {phone && <span className="tm">{hhmm(m.from)}</span>}
      <span className="tt">{m.title}</span>
    </button>
  )
}

function Lines({ h0, h1, rh }: { h0: number; h1: number; rh: number }) {
  return <>{Array.from({ length: h1 - h0 }, (_, i) => <i key={i} className="ag-hl" style={{ top: i * rh }} />)}</>
}

function Now({ a, h0, rh }: { a: AgendaData; h0: number; rh: number }) {
  return (
    <div className="ag-now" style={{ top: ((a.now - h0 * 60) / 60) * rh }} aria-label={`now ${hhmm(a.now)}`}>
      <span>now {hhmm(a.now)}</span>
    </div>
  )
}

function Chip({ g, x }: { g: G; x: Due }) {
  return (
    <button type="button" className="ag-chip" title={x.title} onClick={() => g.due(x)}>
      <T {...dueTag(x)} /><span>{x.title}</span>
    </button>
  )
}

// The week grid, or one day of it in Day mode.
function Grid({ g, days }: { g: G; days: AgendaDay[] }) {
  const [h0, h1] = hoursOf(g.a.days, 9, 19)
  const rh = RH_LP
  const cols = `56px ${days.map((d) => (d.meetings.length || d.due.length ? 'minmax(0, 1fr)' : 'minmax(0, .45fr)')).join(' ')}`
  const H = (h1 - h0) * rh
  const showNow = g.a.now >= h0 * 60 && g.a.now <= h1 * 60
  return (
    <div className="ag-wk" style={{ gridTemplateColumns: cols }}>
      <span />
      {days.map((d) => <div key={d.key} className={`ag-dh${d.today ? ' on' : ''}${d.meetings.length || d.due.length ? '' : ' off'}`}><b>{weekday(d.date)}</b> {pad(d.date.getDate())}</div>)}
      <span className="ag-ad0" />
      {days.map((d) => (
        <div key={d.key} className="ag-ad">
          {d.allDay.length > 0 && <span className="ad">{d.allDay.join(', ')}</span>}
          {d.due.map((x) => <Chip key={x.key} g={g} x={x} />)}
        </div>
      ))}
      <div className="ag-ax" style={{ height: H }}>
        {Array.from({ length: h1 - h0 }, (_, i) => <span key={i} style={{ top: i * rh }}>{pad(h0 + i)}:00</span>)}
      </div>
      {days.map((d) => (
        <div key={d.key} className={`ag-col${d.meetings.length || d.due.length ? '' : ' off'}`} style={{ height: H }}>
          <Lines h0={h0} h1={h1} rh={rh} />
          {d.meetings.map((m) => <Block key={m.key} g={g} m={m} h0={h0} rh={rh} onOpen={g.pick} />)}
          {d.today && showNow && <Now a={g.a} h0={h0} rh={rh} />}
        </div>
      ))}
    </div>
  )
}

function Legend() {
  return (
    <div className="og-legend" aria-label="Legend">
      <span><i className="og-sw d" />past</span>
      <span><i className="og-sw" />meeting</span>
      <span><i className="og-sw ag-sw-nx" />next</span>
      <span><i className="og-sw ag-sw-due" />due</span>
      <span className="side">times: Paris</span>
    </div>
  )
}

function NextPlate({ g }: { g: G }) {
  const m = g.picked
  if (!m) {
    return (
      <section className="og-pn ag-nx" aria-labelledby="agn">
        <h2 className="og-ph" id="agn"><span>Next</span><span className="pc">A-02</span></h2>
        <div className="og-empty">No meeting left this week.</div>
      </section>
    )
  }
  const next = m === g.a.next
  return (
    <section className="og-pn ag-nx" aria-labelledby="agn">
      <div className="ag-nh">
        <h2 className="og-ph" id="agn"><span>{next ? 'Next' : 'Meeting'}</span><span className="n">{whenOf(g.a, m)}</span><span className="pc">A-02</span></h2>
        <span className="og-acts">
          {m.url && <a className="btn og-go" href={m.url} target="_blank" rel="noreferrer">Open in calendar</a>}
          <More g={g} m={m} />
        </span>
      </div>
      <h3 className="ag-tt">{m.title}</h3>
      <div className="ag-span">{span(m)}</div>
      <Facts g={g} m={m} />
      <div className="ag-foot">
        <button type="button" className="btn og-p" disabled={m.state === 'done'} onClick={() => g.prep(m)}>Prep session</button>
      </div>
    </section>
  )
}

function DueRow({ g, x, d, phone }: { g: G; x: Due; d: AgendaDay; phone?: boolean }) {
  return (
    <div className="ag-due">
      <T {...dueTag(x)} />
      {phone
        ? <span className="og-rt"><b>{x.title}</b></span>
        : <span className="og-rt"><b>{x.title}</b><span>{[d.today ? 'Today' : dayLabel(d), dueWhy(x)].filter(Boolean).join(', ')}</span></span>}
      <button type="button" className="btn og-go" onClick={() => g.due(x)}>{x.mr ? 'Review' : 'Open'}</button>
    </div>
  )
}

function DuePlate({ g }: { g: G }) {
  const rows = g.a.days.flatMap((d) => d.due.map((x) => ({ x, d })))
  return (
    <section className="og-pn ag-dp" aria-labelledby="agd">
      <h2 className="og-ph" id="agd"><span>Due this week</span><span className="n">{rows.length}</span><span className="pc">A-03</span></h2>
      <div className="ag-dl">
        {rows.map(({ x, d }) => <DueRow key={x.key} g={g} x={x} d={d} />)}
        {!rows.length && <div className="og-empty">Nothing due this week.</div>}
      </div>
    </section>
  )
}

function Strip({ g }: { g: G }) {
  return (
    <div className="ag-strip" role="tablist" aria-label="Days">
      {g.a.days.map((d, i) => (
        <button key={d.key} type="button" role="tab" aria-selected={g.day === i} className={`ag-tile${g.day === i ? ' on' : ''}`} onClick={() => g.setDay(i)}>
          <b>{weekday(d.date)}</b>
          <span className="dn">{pad(d.date.getDate())}</span>
          <span className="bl" aria-label={`${d.meetings.length} meetings, ${d.due.length} due`}>
            {d.meetings.slice(0, 4).map((m) => <i key={m.key} />)}
            {d.due.slice(0, 3).map((x) => <i key={x.key} className="du" />)}
          </span>
        </button>
      ))}
    </div>
  )
}

function PhoneDay({ g, open }: { g: G; open: (m: Meeting) => void }) {
  const d = g.a.days[g.day]
  if (!d) return null
  const [h0, h1] = hoursOf([d], 9, 19)
  const rh = RH_PH
  const H = (h1 - h0) * rh
  const showNow = d.today && g.a.now >= h0 * 60 && g.a.now <= h1 * 60
  const n = d.meetings.length
  return (
    <section className="og-pn ag-pd" aria-labelledby="agp">
      <div className="ag-pdh">
        <h2 id="agp">{[dayLabel(d), ...d.allDay].join(', ')}</h2>
        <span className="ct">{n} meeting{n === 1 ? '' : 's'}<Sep />{d.due.length} due</span>
      </div>
      {d.due.length > 0 && <div className="ag-pdue">{d.due.map((x) => <DueRow key={x.key} g={g} x={x} d={d} phone />)}</div>}
      <div className="ag-tl" style={{ height: H + 24 }}>
        <div className="ag-tla">{Array.from({ length: h1 - h0 }, (_, i) => <span key={i} style={{ top: i * rh }}>{pad(h0 + i)}:00</span>)}</div>
        <div className="ag-tlc" style={{ height: H }}>
          <Lines h0={h0} h1={h1} rh={rh} />
          {d.meetings.map((m) => <Block key={m.key} g={g} m={m} h0={h0} rh={rh} phone onOpen={open} />)}
          {showNow && <Now a={g.a} h0={h0} rh={rh} />}
        </div>
      </div>
      {!n && !d.due.length && <div className="og-empty">Nothing on this day.</div>}
    </section>
  )
}

function PhoneDetail({ g, m, back }: { g: G; m: Meeting; back: () => void }) {
  return (
    <div className="og og-m og-page ag">
      <button type="button" className="og-back" onClick={back}>‹ Agenda</button>
      <div className="og-dh">
        <h1>{m.title}</h1>
        <T tag="MEET" tone="x" />
        {m.url && <a className="btn og-go" href={m.url} target="_blank" rel="noreferrer">Calendar</a>}
        <More g={g} m={m} />
      </div>
      <div className="ag-span">{whenOf(g.a, m)}, {span(m)}</div>
      <Facts g={g} m={m} />
      <div className="ag-fill" />
      <div className="pbar"><button type="button" className="btn og-p" disabled={m.state === 'done'} onClick={() => g.prep(m)}>Prep session</button></div>
      {g.said && <div className={`ag-note${g.said.f ? ' c-f' : ''}`} role="status">{g.said.text}</div>}
    </div>
  )
}

export function AgendaG({ snap, refresh }: { snap: Snapshot; refresh: () => Promise<void> }) {
  const g = useAgenda(snap, refresh)
  const laptop = useMedia(LAPTOP)
  const q = useQuery()
  const [mode, setMode] = useState<'week' | 'day'>(q.get('view') === 'day' ? 'day' : 'week')
  // Phone: ?meet=next opens the next meeting as a page (shots, links).
  const [openKey, setOpenKey] = useState<string | null>(q.get('meet') === 'next' ? g.a.next?.key ?? null : null)
  useKeepQuery({ view: mode === 'day' ? 'day' : null })
  const a = g.a
  if (a.off) {
    return (
      <div className={`og ${laptop ? 'og-lp' : 'og-m'} ag`}>
        <div className="og-head"><h1>Agenda</h1><span className="pc">A-00</span></div>
        <section className="og-pn"><div className="og-empty">The mail module is off.</div></section>
      </div>
    )
  }
  const c = countsOf(a)
  const sheet = g.sheet && <Sheet c={g.sheet} onClose={() => g.setSheet(null)} />
  const stale = a.stale && <div className="err" role="alert">The calendar did not refresh: {a.error}</div>
  const said = g.said && <div className={`ag-note${g.said.f ? ' c-f' : ''}`} role="status">{g.said.text}</div>

  if (!laptop) {
    const opened = a.days.flatMap((d) => d.meetings).find((m) => m.key === openKey)
    if (opened) return <><PhoneDetail g={g} m={opened} back={() => setOpenKey(null)} />{sheet}</>
    return (
      <>
        <div className="og og-m ag">
          <div className="og-head"><h1>Agenda</h1><span className="pc">A-00</span><span className="og-sum">W{a.week}</span></div>
          {stale}
          <Strip g={g} />
          <PhoneDay g={g} open={(m) => setOpenKey(m.key)} />
          {said}
        </div>
        {sheet}
      </>
    )
  }

  const day = a.days[g.day] ?? a.days[0]
  const shown = mode === 'week' ? a.days : day ? [day] : []
  const step = mode === 'day'
    ? { label: day ? date(day.date) : '', prev: g.day > 0, next: g.day < a.days.length - 1 }
    : { label: weekRange(a), prev: false, next: false }
  return (
    <>
      <div className="og og-lp ag ag-lp">
        <div className="og-head">
          <h1>Agenda</h1><span className="pc">A-00</span>
          <span className="og-step">
            <button type="button" className="btn" aria-label={mode === 'day' ? 'Previous day' : 'Previous week'} disabled={!step.prev} onClick={() => g.setDay(g.day - 1)}>‹</button>
            <span>{step.label}</span>
            <button type="button" className="btn" aria-label={mode === 'day' ? 'Next day' : 'Next week'} disabled={!step.next} onClick={() => g.setDay(g.day + 1)}>›</button>
          </span>
          <span className="og-seg" role="tablist" aria-label="View">
            {(['week', 'day'] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={mode === v} className={mode === v ? 'on' : ''} onClick={() => setMode(v)}>{v === 'week' ? 'Week' : 'Day'}</button>
            ))}
          </span>
          <button type="button" className="btn og-go" onClick={() => g.setDay(0)}>Today</button>
          <span className="og-sum">today {c.todayMeetings} meetings<Sep />{c.todayDue} due<Sep />week {c.meetings} meetings<Sep />{c.due} due</span>
        </div>
        {stale}
        <section className="og-pn ag-wp" aria-labelledby="agw">
          <h2 className="og-ph" id="agw">
            <span>{mode === 'week' ? `Week ${a.week}` : day ? date(day.date) : ''}</span><span className="pc">A-01</span>
            <span className="side">Click a block or a due chip</span>
          </h2>
          <Grid g={g} days={shown} />
          <Legend />
        </section>
        <div className="og-col">
          <NextPlate g={g} />
          <DuePlate g={g} />
          {said}
        </div>
      </div>
      {sheet}
    </>
  )
}
