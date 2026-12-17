// The Review tab of an MR (item_301, gundam board layout A). The rail shows the MR, where it is and
// crow's verdict; the work side shows the owner's next move and the current step: the summary, one
// finding at a time beside its code, the fixes to apply, then the batch to send. A decision shows at
// once and saves behind it, in order. The batch goes out after one confirm sheet that quotes every
// text, in the background: the page stays usable and shows its progress.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../data/api'
import type { Actions } from '../data/live'
import type { Mr } from '../data/mrs'
import {
  EMPTY_REVIEW, SEV_TAG, STATE_TAG, decided, ends, excerpt, fromSession, label, needsApply, postText, running, shortPath, stageOf, verdictOf,
  type Decision, type Finding, type Review, type ReviewAction, type ReviewCommit, type Step,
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
  // The step a link or a button asked for, null when the page picked it.
  asked: Step | null
  setStep: (s: Step) => void
  at: number
  setAt: (i: number) => void
  edit: { mode: 'edit' | 'chat'; text: string } | null
  setEdit: (e: RV['edit']) => void
  decide: (f: Finding, d: Decision, note?: string) => Promise<void>
  actions: ReviewAction[] | null
  // The review commit of a self or threads review once applied (item_315), null before.
  commit: ReviewCommit | null
  push: () => void
  apply: () => void
  send: (thenApprove?: boolean) => void
  // The batch going out in the background, null when idle.
  sending: { done: number; total: number } | null
  finish: (a: ReviewAction) => void
  said: string
  sheet: Confirm | null
  closeSheet: () => void
  phoneWork: boolean
  setPhoneWork: (v: boolean) => void
}

// The state a decision writes (crow-review-run decide).
const STATE_OF: Record<Decision, Finding['state']> = { accept: 'accepted', refuse: 'refused', edit: 'edited', chat: 'chat', pending: 'pending' }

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
  const [commit, setCommit] = useState<ReviewCommit | null>(null)
  const [said, setSaid] = useState('')
  const [sheet, setSheet] = useState<Confirm | null>(null)
  const [phoneWork, setPhoneWork] = useState(false)
  const [sending, setSending] = useState<RV['sending']>(null)
  // The latest review, patched at once by a decision (fast clicks see each other), and the
  // decisions still saving, in order.
  const rNow = useRef(r)
  rNow.current = r
  const saves = useRef<Promise<void>>(Promise.resolve())
  const saving = useRef(0)
  // Only the latest actions fetch lands: an older one may predate a decision.
  const actSeq = useRef(0)
  // The URL step belongs to the first MR the tab shows (StrictMode reruns effects: no consume-once).
  const urlFor = useRef<string | null>(null)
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
    setStepRaw(want); setEdit(null); setActions(null); setCommit(null); setSaid(''); setLoaded(false); setPhoneWork(!!want)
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
    const n = ++actSeq.current
    const list = await act.reviewActions(ref)
    if (n === actSeq.current) setActions(list)
    return list
  }, [act, key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (on && r.review?.state === 'done') fetchActions().catch((e) => setSaid(e instanceof Error ? e.message : String(e)))
  }, [on, r.review?.state, r.review?.finished, r.apply?.state, fetchActions]) // eslint-disable-line react-hooks/exhaustive-deps
  // The commit shows once the fixes are applied; its push is its own button, apart from the batch.
  const applied = needsApply(r.review?.mode) && r.apply?.state === 'done' && !!r.apply.commit
  const fetchCommit = useCallback(async () => {
    if (!ref) return null
    const c = await act.reviewCommit(ref)
    setCommit(c)
    return c
  }, [act, key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (on && applied) fetchCommit().catch((e) => setSaid(e instanceof Error ? e.message : String(e)))
    else setCommit(null)
  }, [on, applied, r.apply?.commit, r.apply?.pushed?.commit, fetchCommit]) // eslint-disable-line react-hooks/exhaustive-deps

  // The card changes at once and the page moves on; the save runs behind, one at a time. A
  // refused save puts the finding back and says why. No reload: a decision changes nothing else.
  const decide = (f: Finding, d: Decision, note?: string): Promise<void> => {
    if (!ref) return Promise.resolve()
    const was = rNow.current.findings.find((x) => x.id === f.id)
    const fs = rNow.current.findings.map((x) => (x.id === f.id ? { ...x, state: STATE_OF[d], note: (note ?? '').trim() } : x))
    const next = { ...rNow.current, findings: fs }
    rNow.current = next
    setR(next)
    setEdit(null)
    setSaid('')
    if (d !== 'pending') {
      const i = fs.findIndex((x) => x.id === f.id)
      const after = fs.findIndex((x, j) => j > i && !decided(x))
      const any = fs.findIndex((x) => !decided(x))
      if (after >= 0) setAt(after)
      else if (any >= 0) setAt(any)
    }
    saving.current += 1
    saves.current = saves.current.then(async () => {
      try {
        const rep = await act.reviewDecide(ref, f.id, d, note)
        if (!rep.ok) throw new Error(rep.message)
      } catch (e) {
        if (was) setR((cur) => ({ ...cur, findings: cur.findings.map((x) => (x.id === f.id ? was : x)) }))
        setSaid(e instanceof Error ? e.message : String(e))
      } finally {
        saving.current -= 1
        if (!saving.current) await fetchActions().catch(() => [])
      }
    })
    return saves.current
  }

  // Posts the batch in order, in the background. A refusal stops it and says why; the rest
  // stays in the batch. Then the review reloads once, and the approve sheet opens if asked.
  const postAll = async (list: ReviewAction[], thenApprove: boolean) => {
    if (!ref) return
    setSending({ done: 0, total: list.length })
    let ok = true
    for (const [i, a] of list.entries()) {
      try {
        const rep = await act.reviewAct(ref, a.id, a.hash)
        if (!rep.ok) throw new Error(rep.message)
        setSending({ done: i + 1, total: list.length })
      } catch (e) {
        ok = false
        const msg = e instanceof Error ? e.message : String(e)
        setSaid(`${a.title}: ${e instanceof ApiError && e.status === 409 ? 'its text changed, check it and send again' : msg}. ${i} of ${list.length} sent.`)
        break
      }
    }
    if (ok) setSaid(`${list.length} sent.`)
    setSending(null)
    void load()
    if (applied) void fetchCommit().catch(() => {})
    const now = await fetchActions().catch(() => [] as ReviewAction[])
    const a = ok && thenApprove ? now.find((x) => x.kind === 'approve') : undefined
    if (a) finishRef.current(a)
  }

  // One sheet quotes every text of the batch; Post closes it and the batch goes out behind.
  const send = (thenApprove = false) => {
    if (sending) return
    void (async () => {
      try {
        await saves.current
        const list = (await fetchActions()).filter((a) => !ends(a))
        if (!list.length) { setSaid('Nothing to send.'); return }
        const where = (a: ReviewAction) => {
          const f = rNow.current.findings.find((x) => x.id === findingOf(a))
          return f ? `${label(f)}${f.path ? `, ${f.path}${f.line ? `:${f.line}` : ''}` : ''}` : a.title
        }
        const n = list.length
        setSheet({
          title: `Send ${n} to ${mr?.ref ?? 'the MR'}`,
          lead: `Posts ${n === 1 ? 'this text' : `these ${n} texts`} on ${mr?.ref ?? 'the MR'}, in order.${thenApprove ? ' Then the approve sheet opens.' : ''}`,
          quote: list.map((a) => `[${where(a)}]\n${a.text}`).join('\n\n'),
          target: [['MR', mr ? `${mr.ref} ${mr.title}` : ''], ...list.flatMap((a) => a.warnings.map((w) => ['Warning', w] as [string, string]))],
          note: 'These exact texts go to the forge. The page stays usable while they send.', ok: `Send ${n}`,
          run: async () => { void postAll(list, thenApprove) },
        })
      } catch (e) {
        setSaid(e instanceof Error ? e.message : String(e))
      }
    })()
  }

  const closeSheet = () => setSheet(null)

  // Approve or wait: one sheet, then the review reloads with its end recorded.
  const finishRef = useRef<(a: ReviewAction) => void>(() => {})
  const finish = (a: ReviewAction) => {
    if (!ref || !mr) return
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

  finishRef.current = finish

  const fixes = r.findings.filter((f) => (f.state === 'accepted' || f.state === 'edited') && f.fix && !f.apply)
  const apply = () => {
    if (!ref || !mr) return
    setSheet({
      title: `Apply ${fixes.length} fix${fixes.length === 1 ? '' : 'es'} on ${mr.ref}`,
      lead: 'crow commits the accepted fixes in the review worktree.',
      target: [['MR', `${mr.ref} ${mr.title}`], ['Branch', mr.branch], ['Fixes', fixes.map(label).join(', ')]],
      note: r.apply?.commit && !r.apply.pushed ? 'They go into the unpushed review commit. Nothing is pushed.' : 'One commit. Nothing is pushed.', ok: 'Apply fixes',
      run: async () => {
        const rep = await act.reviewApply(ref)
        setSaid(rep.message)
        if (!rep.ok) throw new Error(rep.message)
      },
    })
  }

  // The push: one sheet quoting the exact command. Replies and resolves on fixed threads open after it.
  const push = () => {
    const a = commit?.push
    if (!ref || !mr || !a) return
    setSheet({
      title: a.title, lead: `Pushes the review commit to ${mr.branch || 'the MR branch'}. The pipeline runs once.`,
      quote: a.cmd.join(' '),
      target: [['MR', `${mr.ref} ${mr.title}`], ['Commit', `${commit.commit.slice(0, 8)} ${commit.subject}`],
        ['Files', commit.files.map((x) => x.path).join(', ') || 'none'], ...a.warnings.map((w) => ['Warning', w] as [string, string])],
      note: 'This exact command runs. Replies and resolves wait for it.', ok: 'Push',
      run: async () => {
        try {
          const rep = await act.reviewAct(ref, a.id, a.hash)
          setSaid(rep.message)
          if (!rep.ok) throw new Error(rep.message)
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) { void load(); void fetchCommit() }
          throw e
        }
      },
    })
  }

  return {
    r, loaded, error, step: shown, asked: step, setStep: (s) => { setStepRaw(s); setEdit(null); if (s === 'findings') setAt((i) => (r.findings[i] ? i : firstOpen(r))) },
    at: r.findings[at] ? at : 0, setAt: (i) => { setAt(i); setEdit(null) }, edit, setEdit, decide, actions, commit, push, apply, send, sending, finish, said, sheet, closeSheet,
    phoneWork, setPhoneWork,
  }
}
// The same view handle without the hook (tests, static renders).
export function staticRv(r: Review, over: Partial<RV> = {}): RV {
  const noop = () => {}
  return {
    r, loaded: true, error: '', step: stageOf(r).step, asked: null, setStep: noop, at: firstOpen(r), setAt: noop, edit: null, setEdit: noop,
    decide: async () => {}, actions: null, commit: null, push: noop, apply: noop, send: noop, sending: null, finish: noop, said: '', sheet: null, closeSheet: noop, phoneWork: false, setPhoneWork: noop, ...over,
  }
}

const counts = (r: Review) => ({ done: r.findings.filter(decided).length, all: r.findings.length })
// What the batch will post: accepted or edited findings with text that did not post yet.
const toPost = (r: Review) => r.findings.filter((f) => (f.state === 'accepted' || f.state === 'edited') && !f.posted && postText(f))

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
          {!fromSession(rv.r) && <>
            <button type="button" className="btn" onClick={() => rv.setEdit({ mode: 'edit', text: f.note || f.comment || '' })}>Edit</button>
            <button type="button" className="btn x" onClick={() => rv.setEdit({ mode: 'chat', text: '' })}>Ask crow</button>
          </>}
        </>}
        {f.pattern && <span className="pat">pattern: {f.pattern}{f.seen ? `, seen ${f.seen}x` : ''}</span>}
      </div>
    </div>
  )
}

function Code({ rv, f, i, mr, phone, nav = true }: { rv: RV; f: Finding; i: number; mr: Mr; phone?: boolean; nav?: boolean }) {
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
      {!phone && nav && <Nav rv={rv} />}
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
        <span className="mr-note">{running ? 'Applying. This refreshes every 20 s.' : failed ? `${failed} did not apply. Apply again, or send the rest.` : 'Fixes go into one review commit. You push it from Send.'}</span>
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
        <CommitCard rv={rv} waiting={!rv.commit?.push ? (list ?? []).length : r.review?.mode === 'threads' ? r.findings.filter((f) => f.apply?.status === 'fixed').length : 0} />
        {(list ?? []).map((a) => {
          const f = r.findings.find((x) => x.id === findingOf(a))
          return (
            <div key={a.id} className="it">
              <T tag={f ? label(f) : KIND_TAG[a.kind]} tone="t" />
              <div>
                <div className="w">{a.kind !== 'comment' && `${KIND_TAG[a.kind]}, `}{f?.path ? `${shortPath(f.path)}${f.line ? `:${f.line}` : ''}` : a.title}</div>
                <div className="q">{a.text}</div>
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
        <span className="mr-note">{end.length ? 'Approve, or wait for the author to push.' : 'You confirm every text once, then the batch sends.'}</span>
        {end.length ? end.map((a) => <button key={a.id} type="button" className={`btn${a.kind === 'approve' && verdictOf(r).say === 'approve' ? ' p' : a.kind === 'wait' && verdictOf(r).say === 'changes' ? ' p' : ''}`} onClick={() => rv.finish(a)}>{a.kind === 'approve' ? 'Approve' : 'Wait on author'}</button>)
          : list && !list.length ? <button type="button" className="btn p" onClick={() => rv.setStep('summary')}>Done ›</button>
          : <button type="button" className="btn p" disabled={!list || !!rv.sending} onClick={() => rv.send()}>{rv.sending ? `Sending ${rv.sending.done + 1} of ${rv.sending.total}` : `Send ${list?.length ?? ''}`}</button>}
      </div>
    </section>
  )
}

// The review commit (item_315): sha, subject, files and warnings, the diff on demand, and the push.
// Replies and resolves on fixed threads wait for the push; the batch Send runs them after it.
export function CommitCard({ rv, waiting }: { rv: RV; waiting: number }) {
  const [diff, setDiff] = useState(false)
  const c = rv.commit
  if (!c?.commit) return null
  const out = !c.push
  return (
    <div className={`mr-cm${out ? ' out' : ''}`} aria-label="Review commit">
      <div className="h">
        <T tag={out ? 'PSHD' : 'LOCAL'} tone={out ? 'd' : 't'} />
        <b>{c.commit.slice(0, 8)}</b><span className="s">{c.subject}</span>
      </div>
      <div className="fs">{c.files.map((x) => <span key={x.path}>{shortPath(x.path)} <i className="a">+{x.added}</i> <i className="r">-{x.removed}</i></span>)}</div>
      {c.warnings.map((w) => <div key={w} className="mr-note c-f">{w}</div>)}
      <div className="mr-note">{out ? `Pushed${c.pushed?.at ? ` ${c.pushed.at.slice(11, 16)}` : ''}.${waiting ? ` ${plural(waiting, ['thread action', 'thread actions'])} to send.` : ''}`
        : `Not pushed. A new apply amends this commit.${waiting ? ` ${plural(waiting, ['thread action waits', 'thread actions wait'])} for the push.` : ''}`}</div>
      <div className="mr-wa">
        <button type="button" className="btn" aria-expanded={diff} onClick={() => setDiff(!diff)}>{diff ? 'Hide my edits' : 'Review my edits'}</button>
        {c.push && <button type="button" className="btn p" onClick={rv.push}>Push {c.commit.slice(0, 8)}</button>}
      </div>
      {diff && <Patch text={c.patch} />}
    </div>
  )
}

function Patch({ text }: { text: string }) {
  if (!text) return <div className="og-empty">No diff to show.</div>
  return (
    <div className="mr-src mr-patch">
      {text.replace(/\n$/, '').split('\n').map((l, k) => {
        const head = /^(diff |index |--- |\+\+\+ |@@)/.test(l)
        const kind = head ? 'h' : l[0] === '+' ? 'a' : l[0] === '-' ? 'r' : 'c'
        return <div key={k} className="mr-ln" data-k={kind}><span className="n" /><span className="p">{head ? '' : l[0] === ' ' ? '' : l[0]}</span><span className="c">{head ? l : l.slice(1)}</span></div>
      })}
    </div>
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

// The Your review tab of the MR page (item_314, mockup B): crow's call, one row per finding with
// Keep / Drop / Edit, then one send bar. A row opens on its code and crow's full note.
const SEV_TONE: Record<Finding['severity'], string> = { blocking: 'f', suggestion: 'n', question: 'n', nit: 'x' }
const SEV_ONE: Record<Finding['severity'], [string, string]> = {
  blocking: ['blocking', 'blocking'], suggestion: ['suggestion', 'suggestions'], question: ['question', 'questions'], nit: ['nit', 'nits'],
}
const plural = (n: number, [one, many]: [string, string]) => `${n} ${n === 1 ? one : many}`
const where = (f: Finding) => (f.path ? `${shortPath(f.path)}${f.line ? `:${f.line}` : ''}` : 'whole MR')

export function ReviewTab({ rv, mr, start, phone }: { rv: RV; mr: Mr; start: () => void; phone?: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const [approveToo, setApproveToo] = useState(false)
  const r = rv.r
  const run = r.review
  // ?step= links land on their part of the page: the summary, the findings, or the send bar.
  const ready = run?.state === 'done'
  const asked = rv.asked
  useEffect(() => {
    const at = asked && { summary: '.mr-call', findings: '.mg-fds', apply: '.mg-send', send: '.mg-send' }[asked]
    if (ready && at) requestAnimationFrame(() => document.querySelector(at)?.scrollIntoView({ block: 'center' }))
  }, [ready, asked])
  if (!run || run.state !== 'done') return <div className="mr-work"><Summary rv={rv} mr={mr} start={start} /></div>
  const fs = r.findings
  const live = fs.filter((f) => f.state !== 'refused')
  const block = live.filter((f) => f.severity === 'blocking').map(label)
  const sevs = (['blocking', 'suggestion', 'question', 'nit'] as const).map((s) => [s, fs.filter((f) => f.severity === s).length] as const).filter(([, n]) => n)
  const fin = run.finished
  // Only an approval closes the review: after a wait, approve stays on offer.
  const done = mr.rereview || fin?.as !== 'approved' ? undefined : fin
  const peer = run.mode === 'peer'
  const kept = fs.filter((f) => (f.state === 'accepted' || f.state === 'edited') && !f.posted).length
  const left = fs.filter((f) => !decided(f)).length
  const sent = fs.filter((f) => f.posted).length
  const batch = rv.actions?.filter((a) => !ends(a)) ?? null
  const end = (rv.actions ?? []).filter(ends)
  const nSend = batch ? batch.length : toPost(r).length
  const fixes = needsApply(run.mode) ? fs.filter((f) => (f.state === 'accepted' || f.state === 'edited') && f.fix && (!f.apply || f.apply.status === 'failed')) : []
  const applying = r.apply?.state === 'running'
  const toggle = (f: Finding) => { setOpen(open === f.id ? null : f.id); rv.setEdit(null); rv.setAt(fs.indexOf(f)) }
  const editRow = (f: Finding) => { setOpen(f.id); rv.setAt(fs.indexOf(f)); rv.setEdit({ mode: 'edit', text: f.note || f.comment || '' }) }
  const status = [kept ? `${kept} kept` : '', left ? `${left} left` : '', sent ? `${sent} sent` : 'nothing sent yet'].filter(Boolean).join(', ').replace(/, (nothing sent yet|\d+ sent)$/, ' · $1')
  const canApprove = peer && !block.length && end.some((a) => a.kind === 'approve')
  return (
    <div className="mr-work mg-rv">
      <section className="og-pn mr-pane" aria-label="crow's review">
        {peer ? (
          <div className={`mr-call ${block.length ? 'c-f' : 'c-d'}`} role="status">{block.length ? 'CHANGES NEEDED' : 'CAN APPROVE'}
            <span>{block.length ? `${block.join(', ')} ${block.length === 1 ? 'is' : 'are'} blocking.` : 'No blocking comment.'}
              {sevs.filter(([s]) => s !== 'blocking').length > 0 && ` ${sevs.filter(([s]) => s !== 'blocking').map(([s, n]) => plural(n, SEV_ONE[s])).join(', ')}.`}</span>
            {fin && <span className="fin">{mr.rereview ? `author pushed since your review ${when(fin.at, new Date())}` : `${fin.as === 'approved' ? 'approved' : 'waiting on the author'} ${fin.at.slice(0, 10)}`}</span>}
          </div>
        ) : run.summary && <div className="mr-say">{run.summary}</div>}
        {peer && run.summary && <div className="mr-note">{run.summary}</div>}
        <div className="mg-fds">
          {fs.map((f) => {
            const on = open === f.id
            const st = STATE_TAG[f.state]
            return (
              <div key={f.id} className={`mg-fd${on ? ' on' : ''}${decided(f) ? ' done' : ''}`}>
                <div className="row">
                  <T tag={label(f)} tone={f.posted ? 'd' : f.state === 'refused' ? 'x' : SEV_TONE[f.severity]} />
                  <button type="button" className="x" aria-expanded={on} onClick={() => toggle(f)}>
                    <span className="ti">{f.title}</span>
                    <span className="loc">{where(f)} · {f.posted ? 'sent' : f.severity}{f.apply ? ` · fix ${f.apply.status}` : ''}</span>
                  </button>
                  {!on && <span className="ac">
                    {f.posted ? null : decided(f) ? <>{st && <T tag={st[0]} tone={st[1]} />}<button type="button" className="btn" onClick={() => void rv.decide(f, 'pending')}>Undo</button></>
                      : <>
                        <button type="button" className="btn p" onClick={() => void rv.decide(f, 'accept')}>Keep</button>
                        <button type="button" className="btn" onClick={() => void rv.decide(f, 'refuse')}>Drop</button>
                        {!fromSession(r) && <button type="button" className="btn" onClick={() => editRow(f)}>Edit</button>}
                      </>}
                  </span>}
                </div>
                {on && <Code rv={rv} f={f} i={fs.indexOf(f)} mr={mr} phone={phone} nav={false} />}
              </div>
            )
          })}
          {!fs.length && <div className="og-empty">Nothing to flag.</div>}
        </div>
        {needsApply(run.mode) && <CommitCard rv={rv} waiting={!rv.commit?.push ? nSend : run.mode === 'threads' ? fs.filter((f) => f.apply?.status === 'fixed').length : 0} />}
        <div className="mg-send">
          {fixes.length > 0 ? <>
            <span className="mr-note">{applying ? 'Applying. This refreshes every 20 s.' : `${plural(fixes.length, ['fix', 'fixes'])} to apply first.${rv.commit?.push ? ' They amend the unpushed commit.' : ' Nothing is pushed yet.'}`}</span>
            <button type="button" className="btn p" disabled={applying} onClick={rv.apply}>{applying ? 'Applying' : `Apply ${plural(fixes.length, ['fix', 'fixes'])}`}</button>
          </> : rv.commit?.push ? <span className="mr-note">Review your edits, then push. Replies and resolves send after the push.</span>
          : nSend > 0 ? <>
            {canApprove && <label className="chk"><input type="checkbox" checked={approveToo} onChange={(e) => setApproveToo(e.target.checked)} />Approve too</label>}
            <span className="mr-note">{status}</span>
            <button type="button" className="btn p" disabled={!batch || !!rv.sending} onClick={() => rv.send(approveToo && canApprove)}>
              {rv.sending ? `Sending ${rv.sending.done + 1} of ${rv.sending.total}` : `Send ${plural(nSend, peer ? ['comment', 'comments'] : ['thread action', 'thread actions'])}`}</button>
          </> : left > 0 ? <span className="mr-note">{status}. Keep or drop each finding first.</span>
            : end.length && !done ? <>
              <span className="mr-note">{mr.rereview ? 'The author pushed since your review.' : fin ? `Waiting on the author since ${fin.at.slice(0, 10)}.` : sent ? 'Every comment is sent.' : 'Nothing to send.'} {block.length ? 'Wait for the author to fix the blocking ones.' : 'Approve, or wait on the author.'}</span>
              {end.map((a) => <button key={a.id} type="button" className={`btn${(a.kind === 'approve') === !block.length ? ' p' : ''}`} onClick={() => rv.finish(a)}>{a.kind === 'approve' ? 'Approve' : 'Wait on author'}</button>)}
            </> : done ? <span className="mr-note">Approved {done.at.slice(0, 10)}. It comes back when the author pushes.</span>
              : <span className="mr-note">{rv.actions ? (sent ? 'Everything is sent.' : 'Nothing to send.') : 'Loading the batch.'}</span>}
          <button type="button" className="btn" onClick={start}>Run again</button>
        </div>
        {rv.said && <div className="mr-note" role="status">{rv.said}</div>}
        {rv.error && <div className="err" role="alert">{rv.error}</div>}
      </section>
    </div>
  )
}

