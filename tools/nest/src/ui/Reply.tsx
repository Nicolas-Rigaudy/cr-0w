import { Fragment } from 'react'
import { partsOf, spansOf, type Align } from '../data/conversation'

// One reply renderer for every chat (item_287): the session chat and the butler rail,
// sheet and Home parse the same Markdown subset (paragraphs, list rows, headings, code, bold, tables).

export function Spans({ text }: { text: string }) {
  return <>{spansOf(text).map((s, i) => (s.t === 'b' ? <b key={i}>{s.text}</b> : s.t === 'code' ? <code key={i}>{s.text}</code> : <Fragment key={i}>{s.text}</Fragment>))}</>
}

const AL: Record<Align, 'left' | 'center' | 'right' | undefined> = { l: 'left', c: 'center', r: 'right', '': undefined }

// A wide table scrolls inside its own box (item_341); the message never widens the page.
function Table({ head, align, rows }: { head: string[]; align: Align[]; rows: string[][] }) {
  return (
    <div className="tbl">
      <table>
        <thead><tr>{head.map((c, k) => <th key={k} style={AL[align[k]] ? { textAlign: AL[align[k]] } : undefined}><Spans text={c} /></th>)}</tr></thead>
        <tbody>{rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} style={AL[align[k]] ? { textAlign: AL[align[k]] } : undefined}><Spans text={c} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function Reply({ text }: { text: string }) {
  return (
    <>
      {partsOf(text).map((p, i) =>
        p.t === 'li' ? <div key={i} className="li"><b>{p.mark}</b><span><Spans text={p.text} /></span></div>
          : p.t === 'code' ? <pre key={i}>{p.text}</pre>
            : p.t === 'table' ? <Table key={i} head={p.head} align={p.align} rows={p.rows} />
            : <p key={i} className={p.t === 'h' ? 'h' : undefined}><Spans text={p.text} /></p>)}
    </>
  )
}
