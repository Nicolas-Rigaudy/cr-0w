// The Review tab of an MR (item_301, gundam board layout A). The rail shows the MR, where it is and
// crow's verdict; the work side shows the owner's next move and the current step: the summary, one
// finding at a time beside its code, the fixes to apply, then the batch to send. Decisions save at
// once. Every post goes out alone, behind a confirm sheet that quotes its exact text.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../data/api'
import type { Actions } from '../data/live'
import { JOB_TAG, mrsTag, type Mr } from '../data/mrs'
import {
  EMPTY_REVIEW, SEV_SAY, SEV_TAG, STATE_TAG, decided, ends, excerpt, label, needsApply, postText, running, severityRows, shortPath, stageOf, verdictOf,
  type Decision, type Finding, type Review, type ReviewAction, type Step,
} from '../data/review'
import type { Confirm } from '../ui/Sheet'
import { Since, Where, when } from './MrStatus'

export const POLL_MS = 20_000

const T = ({ tag, tone }: { tag: string; tone: string }) => <span className="og-tag" data-tone={tone}>{tag}</span>

// The finding a post action belongs to: post-f4, reply-f4 and resolve-f4 all point at F4.
export const findingOf = (a: ReviewAction) => /-(f\d+)$/i.exec(a.id)?.[1] ?? ''
const KIND_TAG: Record<ReviewAction['kind'], string> = { push: 'PUSH', comment: 'POST', reply: 'RPLY', resolve: 'RSLV', approve: 'APRV', wait: 'WAIT' }

// Where the owner is in the review: the run, the picked step and finding, the edit box, the batch.
export interface RV {
  r: Review
  loaded: boolean
  error: string
  step: Step
  setStep: (s: Step) => void
  at: number
  setAt: (i: number) => void
  edit: { mode: 'edit' | 'chat'; text: string } | null
  setEdit: (e: RV['edit']) => void
  decide: (f: Finding, d: Decision, note?: string) => Promise<void>
  actions: ReviewAction[] | null
  apply: () => void
  send: () => void
  finish: (a: ReviewAction) => void
  said: string
  sheet: Confirm | null
  closeSheet: () => void
  phoneWork: boolean
  setPhoneWork: (v: boolean) => void
}

// The first finding still open, else the first one.
const firstOpen = (r: Review) => Math.max(0, r.findings.findIndex((f) => !decided(f)))

// `open` names a step to show first (?step=findings in links and shots); it opens the phone step page.
export function useReview(act: Actions, mr: Mr | null, on: boolean, tick = 0, open: Step | null = null): RV {
  const [r, setR] = useState<Review>(EMPTY_REVIEW)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [step, setStepRaw] = useState<Step | null>(null)
  const [at, setAt] = useState(0)
  const [edit, setEdit] = useState<RV['edit']>(null)
  const [actions, setActions] = useState<ReviewAction[] | null>(null)
  const [said, setSaid] = useState('')
  const [sheet, setSheet] = useState<Confirm | null>(null)
  const [phoneWork, setPhoneWork] = useState(false)
  // The sends still to confirm, and whether the open sheet ran (go on) or was cancelled (stop).
  // The URL step belongs to the first MR the tab shows (StrictMode reruns effects: no consume-once).
  const urlFor = useRef<string | null>(null)
  const queue = useRef<ReviewAction[]>([])
  const ran = useRef(false)
  const ref = mr ? { repo: mr.repo, number: mr.number } : null
  const key = mr ? `${mr.repo}!${mr.number}` : ''

  const load = useCallback(async (keepAt = true) => {
    if (!mr) return
    try {
      const got = await act.review({ repo: mr.repo, number: mr.number })
      setR(got)
      setError('')
      if (!keepAt) setAt(firstOpen(got))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
    setLoaded(true)
  }, [act, key]) // eslint-disable-line react-hooks/exhaustive-deps

  // A new MR (or a review just started) starts fresh on its first open finding.
  // Only the MR, the tab and a new start reset it: a fresh actions handle must not.
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    const sig = `${key}|${tick}`
    if (on && mr && urlFor.current === null) urlFor.current = sig
    const want = open && urlFor.current === sig ? open : null
    setStepRaw(want); setEdit(null); setActions(null); setSaid(''); setLoaded(false); setPhoneWork(!!want)
    // The run loads with the MR, not the tab: the overview and the tab badge show a finished review.
    if (mr) void loadRef.current(false)
  }, [key, on, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  // A run in progress refreshes every 20 s, on any tab.
  const live = running(r)
  useEffect(() => {
    if (!mr || !live) return
    const t = setInterval(() => { void load() }, POLL_MS)
    return () => clearInterval(t)
  }, [key, live, load]) // eslint-disable-line react-hooks/exhaustive-deps

  const shown = step ?? stageOf(r).step
  const fetchActions = useCallback(async () => {
    if (!ref) return []
    const list = await act.reviewActions(ref)
    setActions(list)
    return list
  }, [act, key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (on && shown === 'send' && r.review?.state === 'done') fetchActions().catch((e) => setSaid(e instanceof Error ? e.message : String(e)))
  }, [on, shown, r, fetchActions])

  const decide = async (f: Finding, d: Decision, note?: string) => {
    if (!ref) return
    try {
      const rep = await act.reviewDecide(ref, f.id, d, note)
      setSaid(rep.ok ? '' : rep.message)
      setEdit(null)
      const got = await act.review(ref)
      setR(got)
      // Move on to the next open finding after this one; stay on Undo.
      if (d !== 'pending') {
        const i = got.findings.findIndex((x) => x.id === f.id)
        const next = got.findings.findIndex((x, j) => j > i && !decided(x))
        const any = got.findings.findIndex((x) => !decided(x))
        if (next >= 0) setAt(next)
        else if (any >= 0) setAt(any)
      }
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e))
    }
  }

  const sendOne = (a: ReviewAction): Confirm => {
    const f = r.findings.find((x) => x.id === findingOf(a))
    const where = f?.path ? `${f.path}${f.line ? `:${f.line}` : ''}` : ''
    const left = queue.current.length
    return {
      title: a.title, lead: `${KIND_TAG[a.kind] === 'PUSH' ? 'Pushes' : 'Posts'} this on ${mr?.ref ?? 'the MR'}.${left ? ` ${left} more after this one.` : ''}`,
      quote: a.kind === 'push' ? a.cmd.join(' ') : a.text,
      target: [['MR', mr ? `${mr.ref} ${mr.title}` : ''], ...(f ? [['Finding', `${label(f)}${where ? `, ${where}` : ''}`] as [string, string]] : []),
        ...a.warnings.map((w) => ['Warning', w] as [string, string])],
      note: 'This exact text goes to the forge. Cancel stops the batch.', ok: a.kind === 'push' ? 'Push' : 'Post',
      run: async () => {
        if (!ref) return
        try {
          const rep = await act.reviewAct(ref, a.id, a.hash)
          setSaid(rep.message)
          if (!rep.ok) throw new Error(rep.message)
          ran.current = true
        } catch (e) {
          // The text changed under the sheet: reload so the next try shows the current text.
          if (e instanceof ApiError && e.status === 409) { queue.current = []; void load(); void fetchActions() }
          throw e
        }
      },
    }
  }

  const send = () => {
    void (async () => {
      try {
        const list = (await fetchActions()).filter((a) => !ends(a))
        if (!list.length) { setSaid('Nothing to send.'); return }
        queue.current = list.slice(1)
        ran.current = false
        setSheet(sendOne(list[0]))
      } catch (e) {
        setSaid(e instanceof Error ? e.message : String(e))
      }
    })()
  }

  const closeSheet = () => {
    const next = ran.current ? queue.current.shift() : undefined
    ran.current = false
    if (!next) {
      queue.current = []
      setSheet(null)
      void load()
      void fetchActions().catch(() => {})
      return
    }
    setSheet(sendOne(next))
  }

  // Approve or wait: one sheet, then the review reloads with its end recorded.
  const finish = (a: ReviewAction) => {
    if (!ref || !mr) return
    queue.current = []
    ran.current = false
    const v = verdictOf(r)
    setSheet({
      title: a.kind === 'approve' ? `Approve ${mr.ref}` : `Wait on ${mr.author || 'the author'}`,
      lead: a.kind === 'approve' ? `Approves ${mr.ref} on ${mr.forge === 'github' ? 'GitHub' : 'GitLab'}.` : 'Leaves the MR as it is. Your comments stay posted.',
      ...(a.cmd.length ? { quote: a.cmd.join(' ') } : {}),
      target: [['MR', `${mr.ref} ${mr.title}`], ['Verdict', v.line], ...a.warnings.map((w) => ['Warning', w] as [string, string])],
      note: 'The MR leaves To review until the author pushes new commits.', ok: a.kind === 'approve' ? 'Approve' : 'Wait on author',
      run: async () => {
        try {
          const rep = await act.reviewAct(ref, a.id, a.hash)
          setSaid(rep.message)
          if (!rep.ok) throw new Error(rep.message)
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) { void load(); void fetchActions() }
          throw e
        }
      },
    })
  }

  const fixes = r.findings.filter((f) => (f.state === 'accepted' || f.state === 'edited') && f.fix && !f.apply)
  const apply = () => {
    if (!ref || !mr) return
    ran.current = false
    queue.current = []
    setSheet({
      title: `Apply ${fixes.length} fix${fixes.length === 1 ? '' : 'es'} on ${mr.ref}`,
      lead: 'crow commits the accepted fixes in the review worktree.',
      target: [['MR', `${mr.ref} ${mr.title}`], ['Branch', mr.branch], ['Fixes', fixes.map(label).join(', ')]],
      note: 'Nothing is pushed. The push waits in the batch to send.', ok: 'Apply fixes',
      run: async () => {
        const rep = await act.reviewApply(ref)
        setSaid(rep.message)
        if (!rep.ok) throw new Error(rep.message)
      },
    })
  }

  return {
    r, loaded, error, step: shown, setStep: (s) => { setStepRaw(s); setEdit(null); if (s === 'findings') setAt((i) => (r.findings[i] ? i : firstOpen(r))) },
    at: r.findings[at] ? at : 0, setAt: (i) => { setAt(i); setEdit(null) }, edit, setEdit, decide, actions, apply, send, finish, said, sheet, closeSheet,
    phoneWork, setPhoneWork,
  }
}
// The same view handle without the hook (tests, static renders).
export function staticRv(r: Review, over: Partial<RV> = {}): RV {
  const noop = () => {}
  return {
    r, loaded: true, error: '', step: stageOf(r).step, setStep: noop, at: firstOpen(r), setAt: noop, edit: null, setEdit: noop,
    decide: async () => {}, actions: null, apply: noop, send: noop, finish: noop, said: '', sheet: null, closeSheet: noop, phoneWork: false, setPhoneWork: noop, ...over,
  }
}

const forgeName = (f: string) => (f === 'github' ? 'GitHub' : f === 'gitlab' ? 'GitLab' : f)
const counts = (r: Review) => ({ done: r.findings.filter(decided).length, all: r.findings.length })
// What the batch will post: accepted or edited findings with text that did not post yet.
const toPost = (r: Review) => r.findings.filter((f) => (f.state === 'accepted' || f.state === 'edited') && !f.posted && postText(f))

// R-01: the MR plate. The breadcrumb goes back to the MR list, Details to the MR's other tabs.
function Plate({ mr, back, detail, phone }: { mr: Mr; back: () => void; detail: () => void; phone?: boolean }) {
  return (
    <section className="og-pn mr-plate" aria-label={`${mr.ref} ${mr.title}`}>
      <div className="mr-bc">
        <button type="button" className="mr-crumb" onClick={back}>‹ MRs</button><span>{mr.name}, {forgeName(mr.forge)}</span>
        <T {...mrsTag(mr)} />{!phone && <span className="pc">R-01</span>}
      </div>
      <h2 className="mr-t2"><span className="ref">{mr.ref}</span>{mr.title}</h2>
      <div className="mr-bc"><span>{[mr.role === 'AUTHOR' ? 'you' : mr.author, `${mr.branch} into ${mr.target}`].join(', ')}</span>
        <button type="button" className="mr-crumb side" onClick={detail}>Details ›</button></div>
    </section>
  )
}

// R-02: where the MR stands, with the review steps as buttons.
function Track({ mr, rv }: { mr: Mr; rv: RV }) {
  const r = rv.r
  const c = counts(r)
  const mode = r.review?.mode
  const steps: Array<[Step, string, string]> = [
    ['summary', 'Summary', !r.review ? 'not run' : r.review.state === 'done' ? '✓' : r.review.state],
    ...(r.findings.length ? [['findings', 'Findings', `${c.done} of ${c.all}`] as [Step, string, string]] : []),
    ...(needsApply(mode) ? [['apply', 'Apply', r.apply?.state === 'done' ? '✓' : r.apply?.state ?? ''] as [Step, string, string]] : []),
    ...(r.review?.state === 'done' ? [['send', 'Send', `${toPost(r).length}`] as [Step, string, string]] : []),
  ]
  const now = steps.find(([s]) => s === rv.step)?.[1].toLowerCase() ?? ''
  const dot = (d: boolean, a?: boolean) => <i className={`mr-dot${d ? ' d' : a ? ' a' : ''}`} aria-hidden="true" />
  const pipeTone = mr.pipeline === 'passed' ? 'd' : mr.pipeline === 'failed' ? 'f' : 'x'
  return (
    <section className="og-pn" aria-labelledby="rv-track">
      <h2 className="og-ph" id="rv-track"><span>Where it is</span><span className="pc">R-02</span></h2>
      <div className="mr-track">
        {dot(mr.pipeline === 'passed')}<span className="k">PIPELINE</span>
        <span className="v">{mr.pipeline === 'none' ? <span className="dim">none</span> : <T tag={JOB_TAG[mr.pipeline]} tone={pipeTone} />}</span>
        {dot(false, true)}<span className="k">REVIEW</span><span className="v">{mode || 'review'}{now ? `, ${now}` : ''}</span>
        {steps.map(([s, name, side]) => (
          <button key={s} type="button" className={`mr-sub${rv.step === s ? ' on' : ''}`} aria-current={rv.step === s || undefined}
            onClick={() => { rv.setStep(s); rv.setPhoneWork(true) }}>
            {name}<span className="r">{side}</span>
          </button>
        ))}
        {dot(mr.threads_open === 0 && mr.threads_resolved > 0)}<span className="k">THREADS</span>
        <span className="v">{mr.threads_open || mr.threads_resolved ? `${mr.threads_open} open, ${mr.threads_resolved} resolved` : <span className="dim">none yet</span>}</span>
        {dot(!!mr.approvals && mr.approvals.given >= mr.approvals.required)}<span className="k">APPROVAL</span>
        <span className="v">{mr.approvals ? `${mr.approvals.given} of ${mr.approvals.required}` : <span className="dim">on the forge</span>}</span>
        {dot(!!mr.merged_at)}<span className="k">MERGE</span><span className="v dim">{mr.target}, on the forge</span>
      </div>
    </section>
  )
}

function Meter({ n }: { n: number }) {
  return (
    <svg className="mr-meter" width="58" height="10" viewBox="0 0 58 10" role="img" aria-label={`${n} of 5`}>
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={i * 12} y="0" width="10" height="10" className={i < n ? (n <= 2 ? 'lo' : 'on') : ''} />)}
    </svg>
  )
}

const SQ: Record<Finding['state'], string> = { pending: '', chat: 'e', accepted: 'd', edited: 'd', refused: 'x' }

// R-03: crow's verdict. Per-area meters when the run scores areas, else one row per severity
// with a square per finding in its decision colour.
export function Verdict({ rv, mr }: { rv: RV; mr: Mr }) {
  const r = rv.r
  const go = (id: string) => {
    const i = r.findings.findIndex((f) => label(f) === id)
    if (i >= 0) { rv.setAt(i); rv.setStep('findings'); rv.setPhoneWork(true) }
  }
  const link = (id: string) => <button key={id} type="button" className="mr-fl" onClick={() => go(id)}>{id}</button>
  if (!r.review || r.review.state !== 'done') return null
  const v = verdictOf(r)
  const fin = r.review.finished
  return (
    <section className="og-pn mr-vd" aria-labelledby="rv-vd">
      <h2 className="og-ph" id="rv-vd"><span>crow's verdict</span><span className="n">{r.findings.length} finding{r.findings.length === 1 ? '' : 's'}</span><span className="pc">R-03</span></h2>
      {r.review.mode === 'peer' && <div className={`mr-call ${v.say === 'approve' ? 'c-d' : 'c-f'}`} role="status">{v.say === 'approve' ? 'CAN APPROVE' : 'CHANGES NEEDED'}
        <span>{v.say === 'approve' ? 'No blocking comment.' : v.blocking.map(link)}</span>{fin && <span className="fin">{mr.rereview ? `author pushed since your review ${when(fin.at, new Date())}` : `${fin.as === 'approved' ? 'approved' : 'waiting on the author'} ${fin.at.slice(0, 10)}`}</span>}</div>}
      {r.review.summary && <div className="mr-say">{r.review.summary}</div>}
      {r.areas?.length ? (
        <div className="mr-vm">
          {r.areas.map((a) => [
            <span key={`${a.name}-a`} className="a">{a.name}</span>, <Meter key={`${a.name}-m`} n={a.score} />,
            <span key={`${a.name}-w`} className="w">{a.say}{a.findings?.map((id) => link(id.toUpperCase()))}</span>,
          ])}
        </div>
      ) : (
        <div className="mr-vm sev">
          {severityRows(r.findings).map((s) => {
            const fs = r.findings.filter((f) => f.severity === s.sev)
            return [
              <span key={`${s.sev}-a`} className="a">{SEV_SAY[s.sev]}</span>,
              <span key={`${s.sev}-q`} className="mr-sq" aria-hidden="true">{fs.map((f) => <i key={f.id} className={SQ[f.state]} />)}</span>,
              <span key={`${s.sev}-w`} className="w">{s.ids.map(link)}</span>,
            ]
          })}
        </div>
      )}
    </section>
  )
}

export function ReviewRail({ mr, rv, back, detail }: { mr: Mr; rv: RV; back: () => void; detail: () => void }) {
  return <div className="og-col mr-rail"><Plate mr={mr} back={back} detail={detail} /><Track mr={mr} rv={rv} /><Verdict rv={rv} mr={mr} /></div>
}

function Move({ rv }: { rv: RV }) {
  const s = stageOf(rv.r)
  return (
    <div className={`mr-move${s.step === 'send' ? ' go' : ''}`} role="status">
      <span className="k">YOUR MOVE</span><span className="t">{s.move}</span><span className="s">{s.say}</span>
    </div>
  )
}

// The finding card under its line: crow's note, the text that would post, the decision row.
function Card({ rv, f, i }: { rv: RV; f: Finding; i: number }) {
  const st = STATE_TAG[f.state]
  const text = postText(f) || f.comment || ''
  const e = rv.edit
  return (
    <div className={`mr-card${decided(f) ? ' done' : ''}`}>
      <div className="h"><b>crow</b><span>{label(f)}</span><T tag={SEV_TAG[f.severity]} tone="x" />{st && <T tag={st[0]} tone={st[1]} />}
        <span className="r">{i + 1} of {rv.r.findings.length}</span></div>
      <div className="ti">{f.title}</div>
      <div className="x">{f.body}</div>
      {f.state === 'chat' && f.note && <div className="post"><div className="k">You asked crow</div><div>{f.note}</div>{f.agree && <div className="ans">{f.agree}</div>}</div>}
      {text && !e && <div className="post"><div className="k">{f.posted ? 'Posted' : f.state === 'edited' ? 'Your edit, to be posted' : 'Comment that will be posted'}</div><div>{text}</div></div>}
      {f.fix && !e && <div className="post"><div className="k">Fix{f.apply ? `, ${f.apply.status}` : ''}</div><div>{f.fix}</div></div>}
      {e && (
        <label className="mr-fld">
          <span className="k">{e.mode === 'edit' ? 'The comment as it will post' : 'Your question to crow'}</span>
          <textarea className="field" value={e.text} rows={4} onChange={(ev) => rv.setEdit({ ...e, text: ev.target.value })} />
        </label>
      )}
      <div className="acts">
        {e ? <>
          <button type="button" className="btn p" disabled={!e.text.trim()} onClick={() => void rv.decide(f, e.mode, e.text.trim())}>{e.mode === 'edit' ? 'Save edit' : 'Ask crow'}</button>
          <button type="button" className="btn x" onClick={() => rv.setEdit(null)}>Cancel</button>
        </> : f.posted ? null : decided(f) ? (
          <button type="button" className="btn" onClick={() => void rv.decide(f, 'pending')}>Undo</button>
        ) : <>
          <button type="button" className="btn p" onClick={() => void rv.decide(f, 'accept')}>Accept</button>
          <button type="button" className="btn" onClick={() => void rv.decide(f, 'refuse')}>Refuse</button>
          <button type="button" className="btn" onClick={() => rv.setEdit({ mode: 'edit', text: f.note || f.comment || '' })}>Edit</button>
          <button type="button" className="btn x" onClick={() => rv.setEdit({ mode: 'chat', text: '' })}>Ask crow</button>
        </>}
        {f.pattern && <span className="pat">pattern: {f.pattern}{f.seen ? `, seen ${f.seen}x` : ''}</span>}
      </div>
    </div>
  )
}

function Code({ rv, f, i, mr, phone }: { rv: RV; f: Finding; i: number; mr: Mr; phone?: boolean }) {
  const ex = excerpt(rv.r, f, phone ? 3 : 5)
  const line = (l: { n: number; old?: number; kind: string; text: string }, k: number) => (
    <div key={k} className={`mr-ln${ex && k === ex.at ? ' on' : ''}`} data-k={l.kind === '+' ? 'a' : l.kind === '-' ? 'r' : 'c'}>
      <span className="n">{l.kind === '-' ? '' : l.n}</span><span className="p">{l.kind === ' ' ? '' : l.kind}</span><span className="c">{l.text}</span>
    </div>
  )
  const nums = ex?.lines.filter((l) => l.n) ?? []
  return (
    <section className="og-pn mr-code" aria-label={`${label(f)} in ${f.path ?? 'the MR'}`}>
      <div className="mr-cf">
        <b>{f.path ? (phone ? shortPath(f.path) : f.path) : 'whole MR'}</b>
        {!phone && nums.length > 0 && <span>lines {nums[0].n}-{nums[nums.length - 1].n}</span>}
        {mr.url && <a className="r" href={mr.url} target="_blank" rel="noreferrer">{phone ? 'Forge' : 'Open on forge'} ↗</a>}
      </div>
      <div className="mr-src">
        {ex ? <>{ex.lines.slice(0, ex.at + 1).map(line)}<Card rv={rv} f={f} i={i} />{ex.lines.slice(ex.at + 1).map((l, k) => line(l, k + ex.at + 1))}</>
          : <><div className="mr-noc">{f.path ? `${f.path}${f.line ? `:${f.line}` : ''} is outside the diff.` : 'This finding is about the MR as a whole.'}</div><Card rv={rv} f={f} i={i} /></>}
      </div>
      {!phone && <Nav rv={rv} />}
    </section>
  )
}

const PIP: Record<Finding['state'], string> = { pending: '', chat: 'e', accepted: 'd', edited: 'd', refused: 'x' }

export function Nav({ rv, phone }: { rv: RV; phone?: boolean }) {
  const fs = rv.r.findings
  const prev = fs[rv.at - 1]
  const next = fs[rv.at + 1]
  return (
    <div className={`mr-nx${phone ? ' ph' : ''}`}>
      <button type="button" className="btn" disabled={!prev} onClick={() => rv.setAt(rv.at - 1)}>‹ {prev ? label(prev) : 'start'}</button>
      <span className="mr-pips">
        {fs.map((f, i) => <button key={f.id} type="button" aria-label={label(f)} aria-current={i === rv.at || undefined} className={`${PIP[f.state]}${i === rv.at ? ' on' : ''}`} onClick={() => rv.setAt(i)} />)}
      </span>
      {!phone && <span className="c">finding {rv.at + 1} of {fs.length}</span>}
      {next ? <button type="button" className="btn p" onClick={() => rv.setAt(rv.at + 1)}>{label(next)} ›</button>
        : <button type="button" className="btn p" onClick={() => rv.setStep(needsApply(rv.r.review?.mode) ? 'apply' : 'send')}>{needsApply(rv.r.review?.mode) ? 'Apply' : 'Send'} ›</button>}
    </div>
  )
}

// The summary step: start, wait, retry, or read the result.
function Summary({ rv, mr, start }: { rv: RV; mr: Mr; start: () => void }) {
  const run = rv.r.review
  const c = counts(rv.r)
  return (
    <section className="og-pn mr-pane" aria-labelledby="rv-sum">
      <h2 className="og-ph" id="rv-sum"><span>Summary</span>{run?.model && <span className="n">{run.model}</span>}<span className="pc">R-04</span></h2>
      {!rv.loaded ? <div className="og-empty">Loading the review.</div>
        : !run ? <><div className="mr-say">No review run on {mr.ref} yet.</div><div className="mr-wa"><button type="button" className="btn p" onClick={start}>Start review</button></div></>
          : run.state === 'running' ? <div className="mr-say">crow is reviewing {mr.ref}. This page refreshes every 20 s.</div>
            : run.state === 'failed' ? <><div className="mr-say c-f">{run.reason || 'The review run failed.'}</div><div className="mr-wa"><button type="button" className="btn p" onClick={start}>Start again</button></div></>
              : <>
                <div className="mr-say">{run.summary || (rv.r.findings.length ? `${rv.r.findings.length} findings.` : 'Nothing to flag.')}</div>
                <div className="mr-note">{c.all ? `${c.done} of ${c.all} decided.` : 'No finding to decide.'} Run {run.mode || 'review'}{run.ended_at ? `, ended ${run.ended_at.slice(11, 16)}` : ''}.</div>
                <div className="mr-wa">
                  {c.all > 0 && <button type="button" className="btn p" onClick={() => rv.setStep('findings')}>Go to findings</button>}
                  <button type="button" className="btn" onClick={start}>Run again</button>
                </div>
              </>}
      {rv.error && <div className="err" role="alert">{rv.error}</div>}
    </section>
  )
}

function Apply({ rv }: { rv: RV }) {
  const fs = rv.r.findings.filter((f) => (f.state === 'accepted' || f.state === 'edited') && f.fix)
  const left = fs.filter((f) => !f.apply || f.apply.status === 'failed')
  const failed = fs.filter((f) => f.apply?.status === 'failed').length
  const ap = rv.r.apply
  const running = ap?.state === 'running'
  return (
    <section className="og-pn mr-pane" aria-labelledby="rv-ap">
      <h2 className="og-ph" id="rv-ap"><span>Apply the fixes</span><span className="n">{fs.length}</span><span className="pc">R-04</span>
        {ap && <span className="side">{ap.state}{ap.commit ? `, ${ap.commit.slice(0, 8)}` : ''}</span>}</h2>
      <div className="mr-bx">
        {fs.map((f) => (
          <div key={f.id} className="it">
            <T tag={label(f)} tone={f.apply ? (f.apply.status === 'fixed' ? 'd' : 'f') : 't'} />
            <div><div className="w">{f.path ? `${f.path}${f.line ? `:${f.line}` : ''}` : f.title}{f.apply ? `, ${f.apply.status}` : ''}</div><div className="q">{f.fix}</div>
              {f.apply?.detail && f.apply.status !== 'fixed' && <div className="mr-note c-f">{f.apply.detail}</div>}</div>
          </div>
        ))}
        {!fs.length && <div className="og-empty">No accepted fix to apply.</div>}
      </div>
      {ap?.state === 'failed' && ap.reason && <div className="mr-note c-f">{ap.reason}</div>}
      {ap?.warnings?.map((w) => <div key={w} className="mr-note c-f">{w}</div>)}
      <div className="mr-wa">
        <button type="button" className="btn" onClick={() => rv.setStep('findings')}>‹ Findings</button>
        <span className="mr-note">{running ? 'Applying. This refreshes every 20 s.' : failed ? `${failed} did not apply. Apply again, or send the rest.` : 'Fixes commit in the review worktree. The push waits in the batch.'}</span>
        {failed > 0 && !running && <button type="button" className="btn" onClick={() => rv.setStep('send')}>Send ›</button>}
        {left.length > 0 ? <button type="button" className="btn p" disabled={running} onClick={rv.apply}>{running ? 'Applying' : failed ? `Apply again ${left.length}` : `Apply ${left.length}`}</button>
          : <button type="button" className="btn p" onClick={() => rv.setStep('send')}>Send ›</button>}
      </div>
    </section>
  )
}

function Send({ rv, mr }: { rv: RV; mr: Mr }) {
  const r = rv.r
  const list = rv.actions && rv.actions.filter((a) => !ends(a))
  const end = (rv.actions ?? []).filter(ends)
  const fin = r.review?.finished
  const refused = r.findings.filter((f) => f.state === 'refused').length
  const posted = r.findings.filter((f) => f.posted)
  const unapplied = r.findings.filter((f) => f.apply?.status === 'failed').length
  return (
    <section className="og-pn mr-pane" aria-labelledby="rv-send">
      <h2 className="og-ph" id="rv-send"><span>Send</span><span className="n">{list ? list.length : toPost(r).length}</span><span className="pc">R-04</span>
        {refused > 0 && <span className="side">{refused} refused, folded</span>}</h2>
      <div className="mr-bx">
        {list && list[0]?.kind === 'push' && list.length > 1 && (
          <div className="mr-note">One push, then {list.length - 1} thread action{list.length > 2 ? 's' : ''} in the same send: one pipeline.</div>)}
        {(list ?? []).map((a) => {
          const f = r.findings.find((x) => x.id === findingOf(a))
          return (
            <div key={a.id} className="it">
              <T tag={f ? label(f) : KIND_TAG[a.kind]} tone="t" />
              <div>
                <div className="w">{a.kind !== 'comment' && `${KIND_TAG[a.kind]}, `}{f?.path ? `${shortPath(f.path)}${f.line ? `:${f.line}` : ''}` : a.title}</div>
                <div className="q">{a.kind === 'push' ? a.cmd.join(' ') : a.text}</div>
                {a.warnings.map((w) => <div key={w} className="mr-note c-f">{w}</div>)}
              </div>
            </div>
          )
        })}
        {list && !list.length && !end.length && !fin && <div className="og-empty">{posted.length ? 'Everything is sent.' : unapplied ? `Nothing to send yet: ${unapplied} fix${unapplied > 1 ? 'es' : ''} did not apply. Go back to Apply and run it again.` : 'Nothing to send.'}</div>}
        {!list && <div className="og-empty">Loading the batch.</div>}
        {list && !list.length && (end.length > 0 || fin) && <End rv={rv} end={end} mr={mr} />}
        {posted.map((f) => (
          <div key={f.id} className="it sent">
            <T tag={label(f)} tone="d" />
            <div><div className="w">posted{f.posted?.at ? ` ${f.posted.at.slice(11, 16)}` : ''}</div><div className="q">{f.posted?.text}</div></div>
          </div>
        ))}
      </div>
      <div className="mr-wa">
        <button type="button" className="btn" onClick={() => rv.setStep(needsApply(r.review?.mode) ? 'apply' : 'findings')}>‹ {needsApply(r.review?.mode) ? 'Apply' : 'Findings'}</button>
        <span className="mr-note">{end.length ? 'Approve, or wait for the author to push.' : 'You confirm the exact text once more before it posts.'}</span>
        {end.length ? end.map((a) => <button key={a.id} type="button" className={`btn${a.kind === 'approve' && verdictOf(r).say === 'approve' ? ' p' : a.kind === 'wait' && verdictOf(r).say === 'changes' ? ' p' : ''}`} onClick={() => rv.finish(a)}>{a.kind === 'approve' ? 'Approve' : 'Wait on author'}</button>)
          : list && !list.length ? <button type="button" className="btn p" onClick={() => rv.setStep('summary')}>Done ›</button>
          : <button type="button" className="btn p" disabled={!list} onClick={rv.send}>Send {list?.length ?? ''}</button>}
      </div>
    </section>
  )
}

// The end of a peer review once every comment is out: crow's call, then Approve or Wait (in the action row).
function End({ rv, end, mr }: { rv: RV; end: ReviewAction[]; mr: Mr }) {
  const v = verdictOf(rv.r)
  const fin = mr.rereview ? undefined : rv.r.review?.finished
  if (mr.rereview) {
    return (
      <div className="it mr-end">
        <T tag="RERV" tone="t" />
        <div><div className="w">{mr.author} pushed after your review of {when(mr.rereview.at, new Date()).replace(/^at /, '')}</div>
          <div className="q">Look at what changed above, then approve or wait on the author again.</div></div>
      </div>
    )
  }
  return (
    <div className="it mr-end">
      <T tag={fin ? (fin.as === 'approved' ? 'APRV' : 'WAIT') : v.say === 'approve' ? 'OK' : 'BLCK'} tone={fin ? 'q' : v.say === 'approve' ? 'd' : 'f'} />
      <div>
        <div className="w">{fin ? (fin.as === 'approved' ? `Approved ${fin.at.slice(0, 10)}` : `Waiting on the author since ${fin.at.slice(0, 10)}`) : v.line}</div>
        <div className="q">{fin ? 'The MR is out of To review. It comes back when the author pushes.'
          : end.length ? (v.say === 'approve' ? 'Every comment is posted and none blocks. Approve, or wait on the author.' : 'Every comment is posted. Wait for the author to fix the blocking ones.') : ''}</div>
      </div>
    </div>
  )
}

// After a push on a reviewed MR: where it stands and what changed, before the step's pane.
function Back({ mr, rv, phone }: { mr: Mr; rv: RV; phone?: boolean }) {
  const now = new Date()
  return <section className="og-pn mr-back" aria-label="Since your review"><div className="mr-bx"><Where r={mr} now={now} /><Since history={rv.r.history} now={now} phone={phone} /></div></section>
}

// The work side: the move bar (or what changed since the review), then the step's pane.
// bare: inside the MR page's Your review tab, where the header band already says the move.
export function ReviewWork({ rv, mr, start, phone, bare }: { rv: RV; mr: Mr; start: () => void; phone?: boolean; bare?: boolean }) {
  const f = rv.r.findings[rv.at]
  const step = rv.step === 'findings' && !f ? 'summary' : rv.step
  return (
    <div className="mr-work">
      {bare ? null : mr.rereview ? <Back mr={mr} rv={rv} phone={phone} /> : !phone && <Move rv={rv} />}
      {step === 'summary' && <Summary rv={rv} mr={mr} start={start} />}
      {step === 'findings' && f && <Code rv={rv} f={f} i={rv.at} mr={mr} phone={phone} />}
      {bare && phone && step === 'findings' && f && <Nav rv={rv} phone />}
      {step === 'apply' && <Apply rv={rv} />}
      {step === 'send' && <Send rv={rv} mr={mr} />}
      {rv.said && <div className="mr-note" role="status">{rv.said}</div>}
    </div>
  )
}

// Phone: the overview (plate, move, track, verdict), then one step at a time as its own page.
export function ReviewPhone({ rv, mr, back, detail, start }: { rv: RV; mr: Mr; back: () => void; detail: () => void; start: () => void }) {
  const f = rv.r.findings[rv.at]
  if (rv.phoneWork) {
    return (
      <div className="og og-m og-page mg mr-ph">
        <div className="mr-bc"><button type="button" className="mr-crumb" onClick={() => rv.setPhoneWork(false)}>‹ {mr.ref}</button>
          {rv.step === 'findings' && f && <span className="side">finding {rv.at + 1} of {rv.r.findings.length}</span>}</div>
        <ReviewWork rv={rv} mr={mr} start={start} phone />
        {rv.step === 'findings' && f && <Nav rv={rv} phone />}
      </div>
    )
  }
  const s = stageOf(rv.r)
  return (
    <div className="og og-m og-page mg mr-ph">
      <Plate mr={mr} back={back} detail={detail} phone />
      <div className="mr-move"><span className="k">YOUR MOVE</span><span className="t">{mr.rereview ? 'Look again: the author pushed' : s.move}</span></div>
      {mr.rereview && <Back mr={mr} rv={rv} phone />}
      <Track mr={mr} rv={rv} />
      <Verdict rv={rv} mr={mr} />
      <div className="pbar"><button type="button" className="btn p" onClick={() => rv.setPhoneWork(true)}>{s.step === 'findings' ? 'Decide findings' : s.step === 'send' ? 'Check the batch' : s.step === 'apply' ? 'Apply fixes' : 'Open summary'}</button></div>
    </div>
  )
}
