import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../data/api'
import type { Actions, ItemPrompt } from '../data/live'
import { useAction } from '../data/useAction'
import { useSource } from '../data/useData'
import { deskOpening, navigate } from '../router'
import type { Said } from '../ui/fastConfirm'
import type { CardProps, Toast } from './StartCard'

// Start work on a backlog item (item_330) from the Start card (item_443): a session, opened on
// the Desk once it runs, or a background run through core's queue. Core marks the item In
// progress when a session starts.

const UNDO_MS = 10_000

export async function startSession(act: Actions, p: ItemPrompt, account: string | undefined, refresh: () => Promise<void>,
  open = (tmux: string) => navigate(deskOpening(tmux))): Promise<Said> {
  try {
    const r = await act.startItem(p.project, p.ref, account)
    if (r.ok && r.tmux) open(r.tmux)
    void refresh()
    return { text: r.message || `started ${p.short}`, f: !r.ok }
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) void refresh()
    throw e
  }
}

// Takes a queued start back and says how that went.
export async function undoQueued(act: Actions, id: string): Promise<string> {
  try {
    await act.queueCancel(id)
    return 'Removed from the queue'
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return 'Too late to undo: it left the queue'
    return `Not undone: ${e instanceof Error ? e.message : String(e)}`
  }
}

// The item's button reads pending from the click (item_377): while the prompt loads, then
// while the session starts behind the closed card.
export function useStartItem(refresh: () => Promise<void>) {
  const act = useSource().actions
  const [card, setCard] = useState<CardProps | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const ua = useAction(null, () => {})
  const onClose = useCallback(() => setCard(null), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [toast])
  const start = (project: string, ref: string) => {
    const id = itemId(project, ref)
    const failed = (ok: boolean) => { if (!ok) setSaid({ text: ua.error(id), f: true }) }
    void ua.run(id, async () => {
      const p = await act.itemPrompt(project, ref)
      setCard({
        p,
        onClose,
        onSession: (account) => {
          setCard(null)
          setSaid({ text: `Starting ${p.short}…` })
          void ua.run(id, async () => setSaid(await startSession(act, p, account, refresh))).then(failed)
        },
        onQueued: (e, at) => {
          setCard(null)
          setToast({
            text: `Queued: ${p.title}${at && `, ${at}`}`,
            undo: () => void undoQueued(act, e.id).then((text) => { setToast({ text }); void refresh() }),
          })
          void refresh()
        },
      })
    }).then(failed)
  }
  return { card, toast, said, start, busy: (project: string, ref: string) => ua.pending(itemId(project, ref)) }
}
const itemId = (project: string, ref: string) => `start:${project}:${ref}`
