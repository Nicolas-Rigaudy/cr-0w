// MRs in gundam (item_304, design-system/mrs): one plate level. Laptop is three list plates on the
// left (to review, mine, merged today) and the picked MR on the right with underline tabs. Phone is
// one plate with section headers; an MR opens as a page with ‹ MRs and a 44px action bar.
import { useEffect, useState, type ReactNode } from 'react'
import { JOB_TAG, countsOf, hitsOf, mrSub, mrsTag, patternsFor, sinceReview, whereOf, type Mr, type MrBranch, type MrEvent, type MrJob, type MrThread, type MrsData } from '../data/mrs'
import { ago, sameDay, time } from '../format'
import { Sep } from '../ui/Sep'
import { Sheet } from '../ui/Sheet'
import { LAPTOP, useMedia } from '../ui/useMedia'
import type { Snapshot } from '../data/useData'
import { reviewBtn, useMrs, type A, type M, type Pane, type Tab } from './Mrs'
import { ReviewPhone, ReviewRail, ReviewWork } from './MrsReview'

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

// The MR list beside a review (laptop): every open MR one click away, and a click stays on the Review tab.
function Jump({ m }: { m: M }) {
  const groups: Array<[string, Mr[]]> = [['To review', m.d.review], ['Mine', m.d.mine]]
  return (
    <nav className="og-pn mg-jump" aria-label="MRs">
      {groups.map(([title, list]) => (
        <div key={title} className="mg-grp">
          <h2 className="mg-sh"><span>{title}</span><span className="n">{list.length}</span></h2>
          {list.map((r) => {
            const on = m.picked === r
            return (
              <button key={keyOf(r)} type="button" className={`mg-jr${on ? ' on' : ''}`} aria-current={on || undefined} title={`${r.ref} ${r.title}`}
                onClick={() => { m.open(r); m.setTab('review') }}>
                <MrTag r={r} /><span className="t"><b>{r.ref}</b> {r.title}</span>
              </button>
            )
          })}
          {!list.length && <div className="og-empty">Nothing here.</div>}
        </div>
      ))}
    </nav>
  )
}

function BranchRow({ b, a }: { b: MrBranch; a: A }) {
  return (
    <div className="mg-row br">
      <T tag="BRCH" tone="x" />
      <span className="og-rt"><b>{b.branch}</b><span>{b.name || b.project}, {b.ahead} ahead, no MR</span></span>
      <button type="button" className="btn og-go" onClick={() => a.branch(b)}>Open MR</button>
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
const when = (iso: string, now: Date) => sameDay(new Date(iso), now) ? `at ${time(iso)}` : `${ago(iso, now)} ago`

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

// Where the MR stands: its flow as steps, the current one lit, and one plain sentence.
function Where({ r, now }: { r: Mr; now: Date }) {
  const w = whereOf(r, (iso) => when(iso, now).replace(/^at /, ''))
  return (
    <div className="mg-sec mg-where">
      <ol className="mg-steps" aria-label="Where it stands">
        {w.steps.map((s, i) => <li key={s} className={i < w.at ? 'past' : i === w.at ? 'now' : undefined} aria-current={i === w.at ? 'step' : undefined}>{s}</li>)}
      </ol>
      <div className="mg-say"><T tag={w.you ? 'YOU' : 'THEM'} tone={w.you ? 't' : 'q'} /><span>{w.say}</span></div>
    </div>
  )
}

const EV_TAG: Record<MrEvent['kind'], [string, string]> = {
  push: ['PUSH', 'w'], approve: ['APRV', 'd'], unapprove: ['UNAP', 'f'], request: ['ASK', 'q'], ready: ['RDY', 'q'], draft: ['DRFT', 'q'],
  review: ['REVW', 'q'], merge: ['MRGD', 'd'], comment: ['NOTE', 'x'], bot: ['BOT', 'x'], thread: ['THRD', 'n'], reply: ['RPLY', 'w'],
  resolve: ['DONE', 'd'], end: ['YOU', 't'],
}
// What happened since the owner's last review end (everything when there is none), newest first.
function Since({ history, now, phone }: { history?: MrEvent[]; now: Date; phone?: boolean }) {
  if (!history?.length) return null
  const { since, events } = sinceReview(history)
  return (
    <div className="mg-sec">
      <h3 className="mg-h3"><span>{since ? 'Since your review' : 'History'}</span><span className="pc">{events.length}</span>
        {since && !phone && <span className="side">you ended it {when(since, now)}</span>}</h3>
      {!events.length && <div className="og-empty">Nothing new since your review.</div>}
      <div className="mg-ths">
        {events.map((e, i) => (
          <div key={i} className="mg-th">
            <T tag={EV_TAG[e.kind][0]} tone={EV_TAG[e.kind][1]} />
            <div>
              <div className="tm">{e.who}, {when(e.at, now)}</div>
              <div className="tb mg-clamp">{e.kind === 'resolve' ? `resolved: ${e.text}` : e.kind === 'reply' ? `replied: ${e.text}` : e.text}</div>
              {e.commits?.map((c) => <div key={c.sha} className="mg-cm"><span className="pc">{c.sha}</span> {c.title}</div>)}
            </div>
          </div>
        ))}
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
function facts(r: Mr, now: Date, phone: boolean): Fact[] {
  const failed = r.jobs?.find((j) => j.state === 'failed')?.name
  const t = mrsTag({ ...r, role: 'AUTHOR', merged_at: undefined, draft: false })
  const pipe: ReactNode = r.pipeline === 'none' ? 'none' : <span className="mg-pv"><T {...t} />{failed && r.pipeline === 'failed' ? failed : null}</span>
  const who: Fact | null = r.role === 'AUTHOR'
    ? (r.reviewers?.length ? ['reviewer', r.reviewers.join(', ')] : null)
    : ['author', r.author]
  const f: Array<Fact | null> = phone
    ? [['pipeline', pipe], r.approvals ? ['approvals', `${r.approvals.given} of ${r.approvals.required}`] : null,
      ['threads', `${r.threads_open} open, ${r.threads_resolved} resolved`], who]
    : [['pipeline', pipe], ['threads', `${r.threads_open} open, ${r.threads_resolved} resolved`],
      r.approvals ? ['approvals', `${r.approvals.given} of ${r.approvals.required}`] : null, who, ['updated', `${ago(r.updated, now)} ago`]]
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

// The two visible actions: the review run in its mode (peer, threads, self), then Repo session.
function Acts({ r, m, phone }: { r: Mr; m: M; phone?: boolean }) {
  if (r.merged_at) return null
  const a = m.a
  const [say, go] = reviewBtn(m, r)
  const first = <button type="button" className="btn og-p" onClick={go}>{say}</button>
  if (phone) return <div className="pbar">{first}<button type="button" className="btn og-go" onClick={() => a.session(r)}>Repo session</button></div>
  return (
    <div className="mg-foot">
      {first}
      <button type="button" className="btn og-go" onClick={() => a.session(r)}>Repo session</button>
      <span className="mg-note">Nothing posts before you confirm each action.</span>
    </div>
  )
}

function tabs(m: M, r: Mr, phone: boolean) {
  const hits = hitsOf(patternsFor(m.all, r), r).length
  const list: Array<[Tab, string, number]> = [
    ['overview', 'Overview', 0], ['review', 'Review', m.rv.r.findings.filter((f) => f.state === 'pending').length], ['threads', 'Threads', r.threads_open], ...(phone ? [] : [['pipeline', 'Pipeline', 0] as [Tab, string, number]]), ['patterns', 'Patterns', hits],
  ]
  const shown = phone && m.tab === 'pipeline' ? 'overview' : m.tab
  return (
    <div className={phone ? 'og-tabs' : 'mg-tabs'} role="tablist" aria-label="Detail">
      {list.map(([t, label, n]) => (
        <button key={t} type="button" role="tab" aria-selected={shown === t} className={shown === t ? 'on' : ''} onClick={() => m.setTab(t)}>
          {label}{n ? <span className="n">{n}</span> : null}
        </button>
      ))}
    </div>
  )
}

function Detail({ m }: { m: M }) {
  const r = m.picked
  const [menu, setMenu] = useMenu(r)
  if (!r) return <section className="og-pn og-det mg-det"><div className="og-empty">No MR open on your forges.</div></section>
  const by = r.role === 'AUTHOR' ? 'you' : r.author
  const meta = [`${r.branch} into ${r.target}`, r.name, r.forge === 'github' ? 'GitHub' : r.forge === 'gitlab' ? 'GitLab' : r.forge,
    `opened ${ago(r.created, m.now)} ago by ${by}`, `updated ${ago(r.updated, m.now)} ago`].filter(Boolean).join(', ')
  return (
    <section className="og-pn og-det mg-det" aria-labelledby="mdt">
      <div className="og-dh">
        <h2 id="mdt"><span className="ref">{r.ref}</span> {r.title}</h2>
        <MrTag r={r} />
        <span className="og-acts">
          {r.url && <a className="btn og-go" href={r.url} target="_blank" rel="noreferrer">Open on forge ↗</a>}
          <More r={r} m={m} menu={menu} setMenu={setMenu} />
        </span>
      </div>
      <div className="og-sub">{meta}</div>
      {tabs(m, r, false)}
      <div className="mg-body">
        {m.tab === 'overview' && <>
          <Where r={r} now={m.now} />
          <dl className="mg-fx">{facts(r, m.now, false).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <Since history={m.rv.r.history} now={m.now} />
          <Threads r={r} now={m.now} all list={m.rv.r.threads} />
          <Pipeline r={r} now={m.now} />
        </>}
        {m.tab === 'threads' && <Threads r={r} now={m.now} all list={m.rv.r.threads} />}
        {m.tab === 'pipeline' && <Pipeline r={r} now={m.now} />}
        {m.tab === 'patterns' && <Patterns d={m.all} r={r} />}
      </div>
      <Acts r={r} m={m} />
      {m.a.said && <div className={`mg-note${m.a.said.f ? ' c-f' : ''}`} role="status">{m.a.said.text}</div>}
    </section>
  )
}

function PhoneDetail({ m }: { m: M }) {
  const r = m.picked!
  const [menu, setMenu] = useMenu(r)
  const by = r.role === 'AUTHOR' ? 'you' : r.author
  return (
    <div className="og og-m og-page mg">
      <button type="button" className="og-back" onClick={m.back}>‹ MRs</button>
      <div className="og-dh">
        <h1><span className="ref">{r.ref}</span> {r.title}</h1>
        {r.url && <a className="btn og-go" href={r.url} target="_blank" rel="noreferrer">Forge ↗</a>}
        <More r={r} m={m} menu={menu} setMenu={setMenu} />
      </div>
      <div className="mg-tl"><MrTag r={r} /><span className="og-sub">{r.name}, by {by}, updated {ago(r.updated, m.now)} ago</span></div>
      {tabs(m, r, true)}
      {m.tab === 'threads' ? <Threads r={r} now={m.now} all head={false} list={m.rv.r.threads} />
        : m.tab === 'patterns' ? <Patterns d={m.all} r={r} phone />
          : <>
            <Where r={r} now={m.now} />
            <dl className="og-kv mg-kv">{facts(r, m.now, true).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <Since history={m.rv.r.history} now={m.now} phone />
            <Threads r={r} now={m.now} all list={m.rv.r.threads} />
            <Pipeline r={r} now={m.now} head={false} />
          </>}
      <Acts r={r} m={m} phone />
      {m.a.said && <div className={`mg-note${m.a.said.f ? ' c-f' : ''}`} role="status">{m.a.said.text}</div>}
    </div>
  )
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
  const r = m.picked
  const toList = () => { m.setTab('overview'); m.back() }
  const toDetail = () => m.setTab('overview')
  const start = () => { if (r) m.a.review(r) }
  const stale = m.all.stale && <div className="err" role="alert">MRs did not refresh: {m.all.error}</div>
  const projects = m.all.projects.length > 1 && (
    <span className={laptop ? 'og-seg' : 'og-tabs mg-proj'} role="tablist" aria-label="Projects">
      {['', ...m.all.projects].map((p) => (
        <button key={p || 'all'} type="button" role="tab" aria-selected={m.project === p} className={m.project === p ? 'on' : ''} onClick={() => m.setProject(p)}>{p || 'All'}</button>
      ))}
    </span>
  )
  const sort = <button type="button" className="side mg-sort" onClick={() => setNewest(!newest)}>{newest ? 'Needs you first' : 'Newest first'}</button>

  if (!laptop && m.shown && r && m.tab === 'review') return <>{<ReviewPhone rv={m.rv} mr={r} back={toList} detail={toDetail} start={start} />}{sheet}</>
  if (!laptop && m.shown) return <>{<PhoneDetail m={m} />}{sheet}</>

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
      <div className={`og og-lp mg mg-lp${r && m.tab === 'review' ? ' mr-lp' : ''}`}>
        <div className="og-head">
          <h1>MRs</h1><span className="pc">M-00</span>
          {projects}
          <span className="og-sum">{c.review} to review<Sep />{c.needs} needs you<Sep />{c.waiting} waiting<Sep />{c.merged} merged today</span>
        </div>
        {stale}
        {r && m.tab === 'review' ? <><Jump m={m} /><ReviewRail mr={r} rv={m.rv} back={toList} detail={toDetail} /><ReviewWork rv={m.rv} mr={r} start={start} /></> : <>
        <div className="og-col">
          {PLATES.map(([p, title, code]) => (
            <section key={p} className="og-pn mg-pl" aria-labelledby={`mp-${p}`}>
              <h2 className="og-ph" id={`mp-${p}`}><span>{title}</span><span className="n">{listOf(m.d, p, false).length}</span><span className="pc">{code}</span>{p === 'mine' && m.d.mine.length > 1 && sort}</h2>
              <Rows m={m} p={p} newest={newest} />
            </section>
          ))}
        </div>
        <Detail m={m} />
        </>}
      </div>
      {sheet}
    </>
  )
}
