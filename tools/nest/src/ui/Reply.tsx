import { Fragment } from 'react'
import { partsOf, spansOf } from '../data/conversation'

// One reply renderer for every chat (item_287): the session chat and the butler rail,
// sheet and Home parse the same Markdown subset (paragraphs, list rows, headings, code, bold).

export function Spans({ text }: { text: string }) {
  return <>{spansOf(text).map((s, i) => (s.t === 'b' ? <b key={i}>{s.text}</b> : s.t === 'code' ? <code key={i}>{s.text}</code> : <Fragment key={i}>{s.text}</Fragment>))}</>
}

export function Reply({ text }: { text: string }) {
  return (
    <>
      {partsOf(text).map((p, i) =>
        p.t === 'li' ? <div key={i} className="li"><b>{p.mark}</b><span><Spans text={p.text} /></span></div>
          : p.t === 'code' ? <pre key={i}>{p.text}</pre>
            : <p key={i} className={p.t === 'h' ? 'h' : undefined}><Spans text={p.text} /></p>)}
    </>
  )
}
