import { useEffect, useRef, useState } from 'react'
import type { InboxItem } from '../data/types'
import type { useAnswer } from './answer'

// A work approval (item_175): the exact text in full, then Approve or Reject. Approve opens
// once the end of this text was on screen; a changed text has another hash and starts again.
export interface Seen { hash?: string; mark: (hash: string) => void }
export function useSeen(): Seen {
  const [hash, mark] = useState<string>()
  return { hash, mark }
}

export function ApprovalText({ r, seen }: { r: InboxItem; seen: Seen }) {
  const p = r.approval!
  const end = useRef<HTMLDivElement>(null)
  const { mark } = seen
  useEffect(() => {
    const el = end.current
    if (!el) return
    // On screen and not behind the fixed answer bar of the phone, which an IntersectionObserver
    // would count as visible.
    const t = setInterval(() => {
      const b = el.getBoundingClientRect()
      const top = document.visibilityState === 'visible' && document.elementFromPoint(b.left + 4, b.top + b.height / 2)
      if (top && el.contains(top)) { mark(p.hash); clearInterval(t) }
    }, 250)
    return () => clearInterval(t)
  }, [p.hash, mark])
  return (
    <>
      <dl className="apmeta">
        <dt>To</dt><dd>{p.target}</dd>
        {p.command && <><dt>Runs</dt><dd><code>{p.command}</code></dd></>}
        {p.cwd && <><dt>In</dt><dd>{p.cwd}</dd></>}
      </dl>
      <pre className="aptext" aria-label="Exact text">{p.text}</pre>
      <div ref={end} className="apend sm">End of the text</div>
    </>
  )
}

export function ApprovalActs({ r, a, seen }: { r: InboxItem; a: ReturnType<typeof useAnswer>; seen: Seen }) {
  if (r.state !== 'open' || !r.approval) return null
  const read = seen.hash === r.approval.hash
  return (
    <>
      <input className="inote" placeholder="Note for a reject (optional)" aria-label="Note for a reject"
        value={a.text} onChange={(e) => a.setText(e.target.value)} disabled={a.busy} />
      <div className="btnrow">
        <button type="button" className="btn p" onClick={() => void a.send('approve')} disabled={a.busy || !read} aria-busy={a.busy}>{a.busy ? 'Sending…' : 'Approve'}</button>
        <button type="button" className="btn x" onClick={() => void a.send('reject')} disabled={a.busy}>Reject</button>
        {!read && <span className="sm">Read to the end to approve</span>}
      </div>
    </>
  )
}
