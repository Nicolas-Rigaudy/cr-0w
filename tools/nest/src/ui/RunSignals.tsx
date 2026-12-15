// Run signals (item_457): shown where the run lives (Desk detail, Ops lane), never in the Inbox.
import type { RunSignal } from '../data/ops'
import { time } from '../format'
import { Link } from '../router'

const TONE: Record<string, string> = { question: 'n', blocked: 'f', warning: 'n' }

// Short tag of a signal level, for a lane row.
export const signalTag = (s: RunSignal) => s.level.slice(0, 4).toUpperCase()

// Every signal of a run with its full text, the run label and a link to the run report.
export function RunSignals({ signals, label, report }: { signals?: RunSignal[]; label: string; report?: string }) {
  if (!signals?.length) return null
  return (
    <div className="run-signals" aria-label="Run signals">
      <div className="lbl"><span>Signals · {label}</span>{report && <Link href={report} className="sm">Run report</Link>}</div>
      {signals.map((s) => (
        <div key={`${s.run}:${s.index}`} className={`run-signal${s.open ? '' : ' closed'}`}>
          <span className={`tool c-${TONE[s.level] ?? 't'}`}>{signalTag(s)}</span>
          {s.at && <span className="sm num">{time(s.at)}</span>}
          {!s.open && <span className="sm">closed</span>}
          <div className="quote">{s.text}</div>
        </div>
      ))}
    </div>
  )
}
