import type { Actions, Cut, RescuePreview } from '../data/live'
import { clock } from '../data/ops'
import type { Confirm } from '../ui/Sheet'
import type { OpsAct } from './Ops'

// Rescue of the sessions a usage limit cut (item_366): one row per account at the head of the
// Ops queue, and the sheet that names every session before it moves.

export const cutId = (c: Cut) => `rescue:${c.account}`
// The preview stays pending while the page refreshes behind the sheet: the move has its own id.
export const moveId = (c: Cut) => `rescue-move:${c.account}`
const count = (n: number) => `${n} session${n === 1 ? '' : 's'}`

export function rescueConfirm(p: RescuePreview, move: (to: string) => void): Confirm {
  const open = p.sessions.filter((s) => s.open).length
  return {
    title: `Move ${count(p.sessions.length)} off ${p.source}?`,
    lead: `Each one goes on where it stopped, on ${p.target} unless you pick another account.`,
    target: p.sessions.map((s, i) => [`${i + 1}`, `${s.cwd.split('/').pop()}: ${s.prompt || s.id.slice(0, 8)} · ${s.why || (s.open ? 'still open' : 'cut off')}`]),
    note: [open ? `${count(open)} still open on ${p.source}: closed once the copy is up.` : '',
      p.left.length ? `${count(p.left.length)} left alone: ${p.left[0].why}` : '', `crow rescue ${p.source}`].filter(Boolean).join(' '),
    ok: 'Move',
    pick: { from: p.target },
    run: async (account?: string) => move(account || p.target),
  }
}

export interface RescueDeps {
  act: OpsAct
  preview: Actions['rescuePreview']
  move: Actions['rescue']
  say: (text: string) => void
  ask: (c: Confirm) => void
}

export function startRescue(c: Cut, { act, preview, move, say, ask }: RescueDeps) {
  act(cutId(c), 'queue', 'Checking…', `Checking the sessions of ${c.account}…`, async () => {
    const p = await preview(c.account)
    if (!p.sessions.length) { say(`Nothing to move on ${c.account}.`); return }
    ask(rescueConfirm(p, (to) => act(moveId(c), 'queue', 'Moving…', `Moving ${c.account} to ${to}…`, async () => {
      const r = await move(c.account, to, p.sessions.map((s) => s.id))
      if (r.ok) say(r.message)
      return r
    })))
  })
}

export function CutRows({ cuts, busyAs, onRescue, g }: { cuts: Cut[]; busyAs: (id: string) => string; onRescue: (c: Cut) => void; g: boolean }) {
  if (!cuts.length) return null
  return (
    <div className="ops-ql" role="group" aria-label="Cut by the usage limit">
      {cuts.map((c) => {
        const b = busyAs(moveId(c)) || busyAs(cutId(c))
        const title = `${c.account}: ${count(c.n)} cut by the limit`
        const back = c.back ? `back ${clock(c.back)}` : 'reset time unknown'
        const btn = <button type="button" className={`btn${g ? '' : ' sm p'}`} aria-label={`Rescue ${c.account}`} disabled={!!b} aria-busy={!!b || undefined}
          onClick={() => onRescue(c)}>{g ? b || 'Rescue' : (b || 'Rescue').toUpperCase()}</button>
        return g ? (
          <div key={c.account} className="ops-q og-q k-cut">
            <span /><span className="og-qi">!</span>
            <span className="og-qb"><b>{title}</b><span>{back}</span></span>
            <span className="og-qm" />
            <span className="og-qa">{btn}</span>
          </div>
        ) : (
          <div key={c.account} className="ops-q k-cut">
            <span /><span className="ops-qi num">!</span>
            <span className="ops-qb"><span className="ops-qt">{title}</span><span className="sm num">{back}</span></span>
            <span className="ops-qa">{btn}</span>
          </div>
        )
      })}
    </div>
  )
}
