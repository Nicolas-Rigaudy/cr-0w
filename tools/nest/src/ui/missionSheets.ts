import { ApiError } from '../data/api'
import type { CancelReply, LiveReply, Prompt } from '../data/live'
import type { Mission } from '../data/types'
import { title } from '../format'
import type { Confirm } from './Sheet'

// Mission sheets shared by Desk and the session chat (item_279).

type MissionActs = {
  missionStop(mission: string): Promise<unknown>
  missionCancel(mission: string, reason?: string): Promise<CancelReply>
}

const short = (id: string) => id.replace(/^\d{8}-/, '')

// A refused reply (ok false) throws, so the sheet that sent it shows the message.
export function refused(r: LiveReply): LiveReply {
  if (!r.ok) throw new Error(r.message || `${r.action} ${r.target} refused`)
  return r
}

// Runs one mission call; a 409 refetches first since the view was stale. The error goes
// back to the sheet.
async function call<T>(f: () => Promise<T>, refresh: () => void): Promise<T> {
  try {
    return await f()
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) refresh()
    throw e
  }
}

// Cancels a mission. A failed run kill comes back as the sheet's warning: the mission is
// cancelled, the run may still be alive.
async function cancel(act: MissionActs, id: string, refresh: () => void): Promise<string | undefined> {
  const r = await call(() => act.missionCancel(id), refresh)
  const w = r?.warnings ?? []
  return w.length ? `Mission cancelled. Its run may still be alive: ${w.join('; ')}. Stop it with crow-runs stop.` : undefined
}

// Stop on a run of a mission: the main action cancels the mission (its run stops and the
// tick leaves it). Restart run kills the run only; the tick resumes it.
export function stopMissionRun(o: {
  mission: Mission; run: string; name: string; act: MissionActs
  refresh: () => void; done: (what: 'cancelled' | 'restarted') => void
}): Confirm {
  const { mission: m, act, refresh } = o
  return {
    title: 'Stop mission run', lead: `Stop the run ${o.name} and cancel ${title(m)}.`,
    target: [['mission', short(m.id)], ['run', o.run], ['project', m.project]],
    note: 'Same as crow mission cancel, logged with surface nest. Its commits stay on the run branch. Restart run stops this run only; the mission starts a new one at the next tick.',
    ok: 'Stop and cancel the mission', danger: true,
    run: async () => { const w = await cancel(act, m.id, refresh); o.done('cancelled'); refresh(); return w },
    alt: { label: 'Restart run', run: async () => { await call(() => act.missionStop(m.id), refresh); o.done('restarted'); refresh() } },
  }
}

// Cancel a mission: a queued one leaves the queue, a running one has its run stopped.
export function cancelMission(o: { mission: Mission; act: MissionActs; refresh: () => void; done: () => void }): Confirm {
  const { mission: m, act, refresh } = o
  const running = m.state === 'running'
  return {
    title: 'Cancel the mission?',
    lead: running ? `${title(m)} stops its run and ends for good.` : `${title(m)} leaves the queue for good.`,
    target: [['mission', short(m.id)], ['project', m.project], ['state', m.state]],
    note: `Same as crow mission cancel. Logged with surface nest.${running ? ' Its commits stay on the run branch.' : ''}`,
    ok: 'Cancel mission', danger: true,
    run: async () => { const w = await cancel(act, m.id, refresh); o.done(); refresh(); return w },
  }
}

// Wrap and Clear on a live session: type /wrap or /clear into its window, like the owner
// would. Wrap saves progress and open threads; Clear starts a fresh conversation (the chat
// follows the new session id). Shared by Desk and the session chat.
export type Ritual = 'wrap' | 'clear'
export const RITUAL_LABEL: Record<Ritual, string> = { wrap: 'Wrap', clear: 'Clear' }
export function sessionRitual(o: {
  ritual: Ritual; name: string; where: string; target: Array<[string, string]>
  run: () => Promise<void>
}): Confirm {
  return o.ritual === 'wrap'
    ? {
      title: 'Wrap session', lead: `Type /wrap into ${o.where}: it saves progress, decisions and open threads.`, quote: '/wrap',
      target: o.target, note: 'Lands in the open window, like typing it yourself. Clear once the wrap is done.', ok: 'Wrap',
      run: o.run,
    }
    : {
      title: 'Clear session', lead: `Type /clear into ${o.where}: the session starts a fresh conversation.`, quote: '/clear',
      target: o.target, note: 'Tap again to confirm. Wrap first: the context is dropped. The old conversation can still be resumed.',
      ok: 'Tap again to clear', danger: true, run: o.run,
    }
}

// Cancel on a waiting question (item_546): names what was asked, then denies the prompt.
export function cancelQuestion(p: Prompt, who: string, deny: () => void): Confirm {
  const qs = p.questions ?? []
  return {
    title: 'Cancel this question?', lead: qs.length === 1 ? qs[0].question : `${who} asked ${qs.length} questions.`,
    target: [...(qs.length === 1 ? [] : qs.map((q): [string, string] => [q.header, q.question])), ['session', who]],
    note: 'Same as Escape in the session: it gets no answer. Back keeps the question open.',
    ok: 'Cancel the question', back: 'Back', danger: true,
    run: async () => { deny() },
  }
}
