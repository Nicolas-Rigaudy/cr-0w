import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { pickOf } from '../data/accountPick'
import { useAppSnapshot } from '../data/useData'

// The confirm sheet (item_170, variant A): what happens, the exact text, the
// target, then Cancel and the action. A bottom sheet on the cover screen, a side
// panel from 600px. item_168's answer sheet reuses it.
export interface Confirm {
  title: string
  lead: string
  // The exact text that will be sent, shown as written.
  quote?: string
  target: Array<[string, string]>
  note: string
  ok: string
  // Label of the way out, when the action itself is a cancel (item_546). Default: Cancel.
  back?: string
  // Heavy action: red button. The tap that opened the sheet was the first one.
  danger?: boolean
  // item_313: an action that starts work offers an account pick. run gets the picked
  // account (undefined = auto); from is the preset (the run's or session's own account).
  pick?: { from?: string }
  // A run that resolves with text did its action with a warning (item_279: mission
  // cancelled, run kill failed): the sheet stays open on it with Close only.
  run: (account?: string) => Promise<void | string>
  // A second action shown before the main one (item_279: Restart run next to Stop).
  alt?: { label: string; run: () => Promise<void | string> }
}

export function Sheet({ c, onClose, warned = '' }: { c: Confirm; onClose: () => void; warned?: string }) {
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState(warned)
  const first = useRef<HTMLButtonElement>(null)
  const sel = useRef<HTMLSelectElement>(null)
  const opts = pickOf(useAppSnapshot())
  const [account, setAccount] = useState(c.pick?.from ?? '')
  const chosen = opts.find((o) => o.name === account)
  // A batch opens its next confirm in this same sheet: start it fresh, not stuck on "Working…".
  useEffect(() => { setBusy(false); setError(''); setWarning(warned) }, [c, warned])
  useEffect(() => {
    first.current?.focus()
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [busy, onClose])
  const go = (run: (account?: string) => Promise<void | string>) => async () => {
    setBusy(true)
    setError('')
    try {
      const w = await run(c.pick ? account || undefined : undefined)
      if (typeof w === 'string' && w) {
        setWarning(w)
        setBusy(false)
        return
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
      // A refused start is mostly the account: the pick is the next thing to change.
      if (c.pick) setTimeout(() => sel.current?.focus())
    }
  }
  const body = (
    <>
      <div className="scrim" onClick={busy ? undefined : onClose} aria-hidden="true" />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="grab" aria-hidden="true" />
        <h2 id={id} className="sh">{c.title}</h2>
        <div>{c.lead}</div>
        {c.quote !== undefined && <div className="quote">{c.quote}</div>}
        <dl className="props">
          {c.target.map(([k, v]) => [<dt key={`${k}-t`}>{k}</dt>, <dd key={`${k}-d`}>{v}</dd>])}
        </dl>
        {c.pick && (
          <label className="pick">Account
            <select ref={sel} className="field" value={account} onChange={(e) => setAccount(e.target.value)} disabled={busy}>
              <option value="">auto · a free account</option>
              {c.pick.from && !opts.some((o) => o.name === c.pick?.from) && <option value={c.pick.from}>{c.pick.from}</option>}
              {opts.map((o) => <option key={o.name} value={o.name}>{o.label}</option>)}
            </select>
          </label>
        )}
        {chosen?.live && <div className="sub">{chosen.name} has a live session: this opens a second one.</div>}
        <div className="sub">{c.note}</div>
        {error && <div className="err" role="alert">{error}</div>}
        {warning && <div className="err" role="alert">{warning}</div>}
        <div className="btns">
          {warning
            ? <button ref={first} type="button" className="btn p" onClick={onClose}>Close</button>
            : <>
              <button ref={first} type="button" className="btn" onClick={onClose} disabled={busy}>{c.back ?? 'Cancel'}</button>
              {c.alt && <button type="button" className="btn" onClick={go(c.alt.run)} disabled={busy}>{c.alt.label}</button>}
              <button type="button" className={`btn ${c.danger ? 'xx' : 'p'}`} onClick={go(c.run)} disabled={busy} aria-busy={busy}>
                {busy ? 'Working…' : c.ok}
              </button>
            </>}
        </div>
      </div>
    </>
  )
  // Mounted on the body (item_279): a sheet opened inside a clipped panel (.pn under
  // the cyber clip-path) was cut off with its action button.
  return typeof document === 'undefined' ? body : createPortal(body, document.body)
}
