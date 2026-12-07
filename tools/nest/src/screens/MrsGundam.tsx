// MRs in gundam (item_304, design-system/mrs): one plate level. Laptop is three list plates on the
// left (to review, mine, merged today) and the picked MR on the right with underline tabs. Phone is
// one plate with section headers; an MR opens as a page with ‹ MRs and a 44px action bar.
import { useEffect, useState, type ReactNode } from 'react'
import { JOB_TAG, countsOf, hitsOf, mrSub, mrsTag, patternsFor, sinceReview, whereOf, type Mr, type MrBranch, type MrJob, type MrThread, type MrsData } from '../data/mrs'
import { ago, time } from '../format'
import { Sep } from '../ui/Sep'
import { Sheet } from '../ui/Sheet'
import { LAPTOP, useMedia } from '../ui/useMedia'
import type { Snapshot } from '../data/useData'
import { BranchBtn, reviewBtn, STARTING, useMrs, type A, type M, type Pane, type Tab } from './Mrs'
import { stageOf, verdictOf } from '../data/review'
import { ReviewTab } from './MrsReview'
import { Since, when } from './MrStatus'

const PATTERN_ROWS = 8
const keyOf = (m: Mr) => `${m.project}:${m.ref}`
const PLATES: Array<[Pane, string, string]> = [['review', 'To review', 'M-01'], ['mine', 'Mine', 'M-02'], ['merged', 'Merged today', 'M-03']]

const T = ({ tag, tone }: { tag: string; tone: string }) => <span className="og-tag" data-tone={tone}>{tag}</span>
const MrTag = ({ r }: { r: Mr }) => <T {...mrsTag(r)} />

// Mine keeps what needs you first; Newest first sorts by the last update.
function listOf(d: MrsData, p: Pane, newest: boolean): Mr[] {
  if (p === 'review') return d.review
  if (p === 'merged') return d.merged
  return newest ? [...d.mine].sort((a, c) => Date.parse(c.updated) - Date.parse(a.updated)) : d.mine
}

function Row({ m, r, flat }: { m: M; r: Mr; flat?: boolean }) {
  const on = !flat && m.picked === r
  const merged = r.merged_at ? time(r.merged_at) : ''
  return (
    <button type="button" className={`mg-row${on ? ' on' : ''}`} aria-current={on || undefined} onClick={() => m.open(r)}>
      <MrTag r={r} />
      <span className="og-rt"><b>{r.ref} {r.title}</b><span>{mrSub(r, merged)}</span></span>
      <span className="mg-age">{merged || ago(r.updated, m.now)}</span>
    </button>
  )
}

function BranchRow({ b, a }: { b: MrBranch; a: A }) {
  return (
    <div className="mg-row br">
      <T tag="BRCH" tone="x" />
      <span className="og-rt"><b>{b.branch}</b><span>{b.name || b.project}, {b.ahead} ahead, no MR</span></span>
      <BranchBtn b={b} a={a} cls="btn og-go" />
    </div>
  )
}

// flat: the phone list. No detail sits beside it, and rows never show as picked.
function Rows({ m, p, newest, flat }: { m: M; p: Pane; newest: boolean; flat?: boolean }) {
  const list = listOf(m.d, p, newest)
  const branches = p === 'mine' ? m.d.branches : []
  return (
    <div className="mg-list">
      {list.map((r) => <Row key={keyOf(r)} m={m} r={r} flat={flat} />)}
      {branches.map((b) => <BranchRow key={`${b.project}:${b.branch}`} b={b} a={m.a} />)}
      {!list.length && !branches.length && <div className="og-empty">{p === 'merged' ? 'Nothing merged today.' : 'Nothing here.'}</div>}
    </div>
  )
}

function Stages({ jobs, phone }: { jobs: MrJob[]; phone?: boolean }) {
  return (
    <div className={`mg-stages${phone ? ' ph' : ''}`} aria-label="Stages">
      {jobs.map((j) => (
        <div key={j.name} className="mg-st" data-s={j.state}>
          <span className="nm">{j.name}</span>
          <span className="sv">{JOB_TAG[j.state]}{!phone && j.duration ? ` ${j.duration}` : ''}</span>
        </div>
      ))}
    </div>
  )
}

const PIPE_SAY: Record<Mr['pipeline'], string> = { passed: 'passed', failed: 'failed', running: 'running', none: '' }

function Pipeline({ r, now, head = true }: { r: Mr; now: Date; head?: boolean }) {
  if (!r.jobs?.length && !r.failure) return <div className="og-empty">No pipeline details.</div>
  return (
    <div className="mg-sec">
      {head && <h3 className="mg-h3"><span>Pipeline</span>{r.pipeline_id ? <span className="pc">#{r.pipeline_id}</span> : null}
        {PIPE_SAY[r.pipeline] && <span className="side">{PIPE_SAY[r.pipeline]} {ago(r.updated, now)} ago</span>}</h3>}
      {!!r.jobs?.length && <Stages jobs={r.jobs} phone={!head} />}
      {r.failure && <pre className="mg-flog">{r.failure}</pre>}
    </div>
  )
}

// A comment's state: resolved (by whom, when), answered by the author, or open.
function threadState(t: MrThread, r: Mr, now: Date): { tag: string; tone: string; say: string } {
  const last = t.replies?.[t.replies.length - 1]
  if (t.resolved) return { tag: 'DONE', tone: 'd', say: `resolved${t.resolved_by ? ` by ${t.resolved_by}` : ''}${t.resolved_at ? ` ${when(t.resolved_at, now)}` : ''}` }
  if (last && last.author !== t.author) return { tag: 'RPLD', tone: 'w', say: `${last.author} replied ${when(last.at, now)}` }
  return { tag: 'OPEN', tone: 'n', say: r.role === 'AUTHOR' && t.author !== 'you' ? 'waiting on your answer' : 'no answer yet' }
}

function Threads({ r, now, all, head = true, list: got }: { r: Mr; now: Date; all?: boolean; head?: boolean; list?: MrThread[] }) {
  if (got?.length) r = { ...r, threads: got }
  if (!r.threads) return <div className="og-empty">{r.threads_open} open, {r.threads_resolved} resolved. Thread texts open on the forge.</div>
  const list = r.threads.filter((t) => all || !t.resolved)
  return (
    <div className="mg-sec">
      {head && <h3 className="mg-h3"><span>{all ? 'Threads' : 'Open threads'}</span><span className="pc">{all ? r.threads.length : r.threads_open}</span>
        {!all && <span className="side">{r.threads_resolved} resolved</span>}</h3>}
      <div className="mg-ths">
        {list.map((t, i) => {
          const st = threadState(t, r, now)
          return (
            <div key={t.id ?? i} className="mg-th">
              <T tag={st.tag} tone={st.tone} />
              <div>
                <div className="tm">{[t.path && `${t.path}${t.line ? `:${t.line}` : ''}`, t.author, `${ago(t.at, now)} ago`].filter(Boolean).join(', ')}</div>
                <div className="tb mg-clamp">{t.body}</div>
                <div className={`ts${t.resolved ? ' c-d' : ''}`}>{st.say}</div>
                {t.replies?.map((x, k) => (
                  <div key={k} className="mg-rp"><span className="tm">{x.author}, {when(x.at, now)}</span><div className="tb mg-clamp">{x.body}</div></div>
                ))}
              </div>
            </div>
          )
        })}
        {!list.length && <div className="og-empty">No open thread.</div>}
      </div>
    </div>
  )
}

function Patterns({ d, r, phone }: { d: MrsData; r: Mr; phone?: boolean }) {
  const all = patternsFor(d, r)
  if (!all.length) return <div className="og-empty">No review pattern in the ledgers.</div>
  const rows = all.slice(0, PATTERN_ROWS)
  return (
    <div className="mg-sec">
      <h3 className="mg-h3"><span>Review patterns</span><span className="pc">{r.name}</span>{!phone && <span className="side">common and project ledger, newest first</span>}</h3>
      <table className="mg-pat">
        <thead><tr><th>pattern</th><th>MRs</th><th>last</th></tr></thead>
        <tbody>
          {rows.map((p) => {
            const hit = !!p.hits?.includes(r.ref)
            return (
              <tr key={p.pattern} className={hit ? 'hit' : undefined}>
                <td><span className="pt"><T tag={hit ? 'HIT' : '–'} tone={hit ? 'n' : 'x'} /><span>{p.pattern}</span></span></td>
                <td>{p.count}</td><td>{p.last ?? ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="mg-note">HIT: this MR matches the pattern.{all.length > rows.length ? ` ${all.length - rows.length} more in the ledgers.` : ''}</div>
    </div>
  )
}

type Fact = [string, ReactNode]
// The band's facts row: pipeline, threads, crow's call, the other person, the last update.
function facts(m: M, r: Mr, phone: boolean): Fact[] {
  const failed = r.jobs?.find((j) => j.state === 'failed')?.name
  const t = mrsTag({ ...r, role: 'AUTHOR', merged_at: undefined, draft: false })
  const pipe: ReactNode = r.pipeline === 'none' ? 'none' : <span className="mg-pv"><T {...t} />{failed && r.pipeline === 'failed' ? failed : null}</span>
  const run = m.rv.r.review
  const crow: Fact | null = run?.state === 'done' && run.mode === 'peer'
    ? ['crow', verdictOf(m.rv.r).say === 'approve' ? 'can approve' : 'changes needed']
    : run?.state === 'running' ? ['crow', 'reviewing'] : null
  const who: Fact | null = r.role === 'AUTHOR'
    ? (r.reviewers?.length ? ['reviewer', r.reviewers.join(', ')] : null)
    : ['author', r.author]
  const f: Array<Fact | null> = [['pipeline', pipe], ['threads', `${r.threads_open} open, ${r.threads_resolved} resolved`],
    r.approvals ? ['approvals', `${r.approvals.given} of ${r.approvals.required}`] : null, crow, who, phone ? null : ['updated', `${ago(r.updated, m.now)} ago`]]
  return f.filter((x): x is Fact => !!x)
}

function useMenu(r: Mr | null) {
  const [menu, setMenu] = useState(false)
  useEffect(() => { setMenu(false) }, [r?.ref, r?.project])
  return [menu, setMenu] as const
}

function More({ r, m, menu, setMenu }: { r: Mr; m: M; menu: boolean; setMenu: (v: boolean) => void }) {
  const copy = (s: string) => () => { void navigator.clipboard?.writeText(s); setMenu(false) }
  const items: Array<[string, () => void]> = [
    ['Copy branch name', copy(r.branch)],
    ...(r.url ? [['Copy MR link', copy(r.url)] as [string, () => void]] : []),
    ...(!r.merged_at ? [['Repo session', () => { setMenu(false); m.a.session(r) }] as [string, () => void]] : []),
  ]
  return (
    <span className="og-mw">
      <button type="button" className="btn og-more" aria-label={`More on ${r.ref}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
      {menu && <div className="og-menu" role="menu">{items.map(([t, f]) => <button key={t} type="button" role="menuitem" onClick={f}>{t}</button>)}</div>}
    </span>
  )
}

type Btn = [string, () => void, boolean?]
// Whose turn it is: the sentence from the MR's state, a sub-line from the review run, the next buttons.
function turnOf(m: M, r: Mr): { you: boolean; say: string; sub: string; btns: Btn[]; tab: Tab } {
  const w = whereOf(r, (iso) => when(iso, m.now).replace(/^at /, ''))
  const rv = m.rv.r
  const run = rv.review
  const s = stageOf(rv)
  const since = !!sinceReview(rv.history).since
  // A band button opens its tab and scrolls to it, so the click always shows something.
  const go = (t: Tab, step?: Parameters<typeof m.rv.setStep>[0]) => () => {
    m.setTab(t); if (step) m.rv.setStep(step)
    requestAnimationFrame(() => document.querySelector(step === 'send' ? '.mg-send' : '.mg-body')?.scrollIntoView({ behavior: 'smooth', block: step === 'send' ? 'center' : 'start' }))
  }
  const [say, start] = reviewBtn(m, r)
  if (r.merged_at) return { you: false, say: 'Merged.', sub: '', btns: [], tab: since ? 'since' : 'threads' }
  if (r.role !== 'AUTHOR') {
    if (r.rereview) return { you: true, say: w.say, sub: 'Look at what changed, then approve or ask again.',
      btns: [['See what changed', go('since'), true], ['Approve or ask again', go('review', 'send')]], tab: 'since' }
    if (!w.you) return { you: false, say: w.say, sub: since ? 'What they did since shows under Since your review.' : '', btns: [], tab: since ? 'since' : 'threads' }
  }
  if (r.role === 'AUTHOR' && r.pipeline === 'failed') return { you: true, say: w.say, sub: r.threads_open ? 'Then answer the open threads.' : '',
    btns: [['See the failure', go('pipeline'), true], ...(r.threads_open ? [[say, start] as Btn] : [])], tab: 'pipeline' }
  if (!run || run.state === 'failed') return { you: w.you, say: w.say, sub: s.say, btns: [[say, start, true]], tab: r.role === 'AUTHOR' && r.threads_open ? 'threads' : 'review' }
  if (run.state === 'running') return { you: false, say: w.say, sub: s.say, btns: [], tab: 'review' }
  const step = s.step
  if (r.role === 'AUTHOR' && !w.you && (step === 'send' || step === 'summary'))
    return { you: false, say: w.say, sub: 'Nothing for you until the reviewer answers.', btns: [["See crow's review", go('review', step)]], tab: 'review' }
  const label = step === 'findings' ? 'Decide findings' : step === 'apply' ? 'Apply fixes' : step === 'send' ? (s.move.startsWith('Approve') ? 'Approve or wait' : 'Check the batch') : 'Open summary'
  return { you: w.you, say: w.say, sub: s.move, btns: [[label, go('review', step), true]], tab: 'review' }
}

// The header band: title and forge, the steps, whose turn with the next buttons, the facts.
function Band({ m, r, phone }: { m: M; r: Mr; phone: boolean }) {
  const [menu, setMenu] = useMenu(r)
  const w = whereOf(r, (iso) => when(iso, m.now).replace(/^at /, ''))
  const t = turnOf(m, r)
  return (
    <div className="mg-band">
      <div className="og-dh">
        {phone ? <h1><span className="ref">{r.ref}</span> {r.title}</h1> : <h2 id="mdt"><span className="ref">{r.ref}</span> {r.title}</h2>}
        <span className="og-acts">
          {r.url && <a className="btn og-go" href={r.url} target="_blank" rel="noreferrer">{phone ? 'Forge ↗' : 'Open on forge ↗'}</a>}
          <More r={r} m={m} menu={menu} setMenu={setMenu} />
        </span>
      </div>
      {!r.merged_at && (
        <ol className="mg-steps" aria-label="Where it stands">
          {w.steps.map((s, i) => <li key={s} className={i < w.at ? 'past' : i === w.at ? 'now' : undefined} aria-current={i === w.at ? 'step' : undefined}>{s}</li>)}
        </ol>
      )}
      <div className={`mg-turn${t.you ? ' you' : ''}`} role="status">
        <T tag={t.you ? 'YOU' : 'THEM'} tone={t.you ? 't' : 'q'} />
        <p>{t.say}{t.sub && <small>{t.sub}</small>}</p>
        {t.btns.length > 0 && <span className="btns">{t.btns.map(([label, f, p]) => <button key={label} type="button" className={`btn${p ? ' og-p' : ''}`} onClick={f} disabled={label === STARTING} aria-busy={label === STARTING || undefined}>{label}</button>)}</span>}
      </div>
      <dl className="mg-fx">{facts(m, r, phone).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  )
}

// The tabs under the band. Since your review shows only after a review; the default is where the turn points.
function tabsOf(m: M, r: Mr): { list: Array<[Tab, string, number]>; shown: Tab } {
  const { since, events } = sinceReview(m.rv.r.history)
  const hits = hitsOf(patternsFor(m.all, r), r).length
  const list: Array<[Tab, string, number]> = [
    ...(since ? [['since', 'Since your review', events.length] as [Tab, string, number]] : []),
    ['review', r.role === 'AUTHOR' ? 'Review' : 'Your review', m.rv.r.findings.filter((f) => f.state === 'pending').length],
    ['threads', 'Threads', r.threads_open], ['pipeline', 'Pipeline', 0], ['patterns', 'Patterns', hits],
  ]
  const want = m.tab === 'overview' ? turnOf(m, r).tab : m.tab
  const shown = list.some(([t]) => t === want) ? want : list[0][0]
  return { list, shown }
}

function Detail({ m, phone }: { m: M; phone: boolean }) {
  const r = m.picked
  if (!r) return <section className="og-pn og-det mg-det"><div className="og-empty">No MR open on your forges.</div></section>
  const { list, shown } = tabsOf(m, r)
  const start = () => m.a.review(r)
  const body = (
    <>
      <Band m={m} r={r} phone={phone} />
      <div className={phone ? 'og-tabs mg-ptabs' : 'mg-tabs'} role="tablist" aria-label="MR">
        {list.map(([t, label, n]) => (
          <button key={t} type="button" role="tab" aria-selected={shown === t} className={shown === t ? 'on' : ''} onClick={() => m.setTab(t)}>
            {label}{n ? <span className="n">{n}</span> : null}
          </button>
        ))}
      </div>
      <div className="mg-body">
        {shown === 'since' && <Since history={m.rv.r.history} now={m.now} phone={phone} />}
        {shown === 'review' && <ReviewTab rv={m.rv} mr={r} start={start} phone={phone} />}
        {shown === 'threads' && <Threads r={r} now={m.now} all head={!phone} list={m.rv.r.threads} />}
        {shown === 'pipeline' && <Pipeline r={r} now={m.now} head={!phone} />}
        {shown === 'patterns' && <Patterns d={m.all} r={r} phone={phone} />}
      </div>
      {m.a.said && <div className={`mg-note${m.a.said.f ? ' c-f' : ''}`} role="status">{m.a.said.text}</div>}
    </>
  )
  if (phone) {
    return (
      <div className="og og-m og-page mg">
        <button type="button" className="og-back mg-pick" onClick={m.back}>‹ MRs<span>{r.name}, {r.role === 'AUTHOR' ? 'yours' : `by ${r.author}`}</span></button>
        {body}
      </div>
    )
  }
  return <section className="og-pn og-det mg-det" aria-labelledby="mdt">{body}</section>
}

export function MrsG({ snap, refresh }: { snap: Snapshot; refresh: () => Promise<void> }) {
  const m = useMrs(snap, refresh)
  const laptop = useMedia(LAPTOP)
  const [newest, setNewest] = useState(false)
  if (m.all.off) {
    return (
      <div className={`og ${laptop ? 'og-lp' : 'og-m'} mg`}>
        <div className="og-head"><h1>MRs</h1><span className="pc">M-00</span></div>
        <section className="og-pn"><div className="og-empty">The forge module is off.</div></section>
      </div>
    )
  }
  const c = countsOf(m.d)
  const sheet = <>{m.a.sheet && <Sheet c={m.a.sheet} onClose={() => m.a.setSheet(null)} />}{m.rv.sheet && <Sheet c={m.rv.sheet} onClose={m.rv.closeSheet} />}</>
  const stale = m.all.stale && <div className="err" role="alert">MRs did not refresh: {m.all.error}</div>
  const projects = m.all.projects.length > 1 && (
    <span className={laptop ? 'og-seg' : 'og-tabs mg-proj'} role="tablist" aria-label="Projects">
      {['', ...m.all.projects].map((p) => (
        <button key={p || 'all'} type="button" role="tab" aria-selected={m.project === p} className={m.project === p ? 'on' : ''} onClick={() => m.setProject(p)}>{p || 'All'}</button>
      ))}
    </span>
  )
  const sort = <button type="button" className="side mg-sort" onClick={() => setNewest(!newest)}>{newest ? 'Needs you first' : 'Newest first'}</button>

  if (!laptop && m.shown) return <><Detail m={m} phone />{sheet}</>

  if (!laptop) {
    return (
      <>
        <div className="og og-m mg">
          <div className="og-head">
            <h1>MRs</h1><span className="pc">M-00</span>
            <span className="og-sum">{c.needs ? `${c.needs} needs you` : `${c.review} to review`}</span>
          </div>
          {projects}
          {stale}
          <section className="og-pn mg-one" aria-label="MRs">
            {PLATES.map(([p, title]) => (
              <div key={p} className="mg-grp">
                <h2 className="mg-sh"><span>{title}</span><span className="n">{listOf(m.d, p, false).length}</span></h2>
                <Rows m={m} p={p} newest={false} flat />
              </div>
            ))}
          </section>
        </div>
        {sheet}
      </>
    )
  }

  return (
    <>
      <div className="og og-lp mg mg-lp">
        <div className="og-head">
          <h1>MRs</h1><span className="pc">M-00</span>
          {projects}
          <span className="og-sum">{c.review} to review<Sep />{c.needs} needs you<Sep />{c.waiting} waiting<Sep />{c.merged} merged today</span>
        </div>
        {stale}
        <div className="og-col">
          {PLATES.map(([p, title, code]) => (
            <section key={p} className="og-pn mg-pl" aria-labelledby={`mp-${p}`}>
              <h2 className="og-ph" id={`mp-${p}`}><span>{title}</span><span className="n">{listOf(m.d, p, false).length}</span><span className="pc">{code}</span>{p === 'mine' && m.d.mine.length > 1 && sort}</h2>
              <Rows m={m} p={p} newest={newest} />
            </section>
          ))}
        </div>
        <Detail m={m} phone={false} />
      </div>
      {sheet}
    </>
  )
}
