// Where an MR stands and what happened since the owner's review: shared by the overview tab and
// the review screen, so both say the same thing.
import { sinceReview, whereOf, type Mr, type MrEvent } from '../data/mrs'
import { ago, sameDay, time } from '../format'

const T = ({ tag, tone }: { tag: string; tone: string }) => <span className="og-tag" data-tone={tone}>{tag}</span>

export const when = (iso: string, now: Date) => sameDay(new Date(iso), now) ? `at ${time(iso)}` : `${ago(iso, now)} ago`

// Where the MR stands: its flow as steps, the current one lit, and one plain sentence.
export function Where({ r, now }: { r: Mr; now: Date }) {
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

export const EV_TAG: Record<MrEvent['kind'], [string, string]> = {
  push: ['PUSH', 'w'], approve: ['APRV', 'd'], unapprove: ['UNAP', 'f'], request: ['ASK', 'q'], ready: ['RDY', 'q'], draft: ['DRFT', 'q'],
  review: ['REVW', 'q'], merge: ['MRGD', 'd'], comment: ['NOTE', 'x'], bot: ['BOT', 'x'], thread: ['THRD', 'n'], reply: ['RPLY', 'w'],
  resolve: ['DONE', 'd'], end: ['YOU', 't'],
}
// What happened since the owner's last review end (everything when there is none), newest first.
export function Since({ history, now, phone }: { history?: MrEvent[]; now: Date; phone?: boolean }) {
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

