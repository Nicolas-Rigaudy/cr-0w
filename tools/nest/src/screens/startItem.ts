import { useState } from 'react'
import { ApiError } from '../data/api'
import type { Actions, ItemPrompt } from '../data/live'
import { useSource } from '../data/useData'
import { deskOpening, navigate } from '../router'
import type { Confirm } from '../ui/Sheet'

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
export function useStartItem(refresh: () => Promise<void>) {
  const act = useSource().actions
  const [sheet, setSheet] = useState<Confirm | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const start = async (project: string, ref: string) => {
    try {
      setSheet(itemConfirm(act, await act.itemPrompt(project, ref), refresh, setSaid))
    } catch (e) {
      setSaid({ text: e instanceof Error ? e.message : String(e), f: true })
    }
  }
  return { sheet, setSheet, said, start }
}
