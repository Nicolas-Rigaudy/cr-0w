import { useState } from 'react'
import { ApiError } from '../data/api'
import type { Actions, ItemPrompt } from '../data/live'
import { useSource } from '../data/useData'
import { deskOpening, navigate } from '../router'
import type { Confirm } from '../ui/Sheet'
import { useAction } from '../data/useAction'
import { fastConfirm } from '../ui/fastConfirm'

// Start a session from a ready backlog item (item_330). One sheet for every surface that
// lists items (Projects, a project page, the Desk): it shows the exact prompt core sends,
// offers the account pick, and opens the session on the Desk once it runs. Core marks the
// item In progress.

type Said = { text: string; f?: boolean }

export function itemConfirm(act: Actions, p: ItemPrompt, refresh: () => Promise<void>, setSaid: (s: Said) => void,
  open = (tmux: string) => navigate(deskOpening(tmux))): Confirm {
  const resume = p.status === 'In progress'
  return {
    title: `${resume ? 'Continue' : 'Start'} ${p.short}`,
    lead: resume ? 'Opens a new session that picks this item up where it stopped.' : 'Opens a session that builds this item.',
    quote: p.prompt,
    target: [['Item', `${p.short} ${p.title}`], ['Project', p.project], ['Status', p.status || 'unknown']],
    note: resume ? 'The item stays In progress.' : 'The item moves to In progress once the session runs.',
    ok: 'Start session',
    pick: {},
    run: async (account?: string) => {
      try {
        const r = await act.startItem(p.project, p.ref, account)
        setSaid({ text: r.message || `started ${p.short}`, f: !r.ok })
        if (r.ok && r.tmux) open(r.tmux)
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) void refresh()
        throw e
      }
      void refresh()
    },
  }
}

// The sheet waits on the prompt from core, so it shows what will be sent and nothing else.
// The item's button reads pending from the click (item_377): while the prompt loads, then
// while the start runs behind the closed sheet.
export function useStartItem(refresh: () => Promise<void>) {
  const act = useSource().actions
  const [sheet, setSheet] = useState<Confirm | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const ua = useAction(null, () => {})
  const start = (project: string, ref: string) => {
    const id = itemId(project, ref)
    void ua.run(id, async () => {
      const p = await act.itemPrompt(project, ref)
      setSheet(fastConfirm(ua, id, itemConfirm(act, p, refresh, setSaid), `Starting ${p.short}…`, setSaid))
    }).then((ok) => { if (!ok) setSaid({ text: ua.error(id), f: true }) })
  }
  return { sheet, setSheet, said, start, busy: (project: string, ref: string) => ua.pending(itemId(project, ref)) }
}
const itemId = (project: string, ref: string) => `start:${project}:${ref}`
