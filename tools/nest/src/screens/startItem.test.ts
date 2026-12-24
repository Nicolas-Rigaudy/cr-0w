import { describe, expect, it, vi } from 'vitest'
import { ApiError, apiActions } from '../data/api'
import { fixtureSource } from '../data/fixtures'
import { startSession, undoQueued } from './startItem'

describe('start an item (item_330, item_443)', () => {
  it('starts a session on the picked account and opens it', async () => {
    const act = fixtureSource().actions
    const p = await act.itemPrompt('demo', 'item_7_do_the_thing')
    const start = vi.spyOn(act, 'startItem')
    const opened: string[] = []
    const refresh = vi.fn(async () => {})
    const said = await startSession(act, p, 'spare', refresh, (t) => opened.push(t))
    expect(start).toHaveBeenCalledWith('demo', 'item_7_do_the_thing', 'spare')
    expect(opened).toHaveLength(1)
    expect(said.text).toContain('item_7 In progress')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('auto account by default; a refusal refreshes and rethrows', async () => {
    const act = fixtureSource().actions
    const p = await act.itemPrompt('demo', 'item_7_x')
    const start = vi.spyOn(act, 'startItem')
    await startSession(act, p, undefined, async () => {}, () => {})
    expect(start).toHaveBeenCalledWith('demo', 'item_7_x', undefined)
    const refresh = vi.fn(async () => {})
    const busy = { ...act, startItem: async () => { throw new ApiError(409, 'item_7 is Done') } }
    await expect(startSession(busy, p, undefined, refresh)).rejects.toThrow('item_7 is Done')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('previews, queues and cancels through core', async () => {
    const calls: unknown[] = []
    const act = apiActions('/api', async (u, init) => { calls.push([String(u), init?.method, init?.body]); return new Response('{"id":"sched-1"}') })
    await act.queuePreview('demo', { when: 'daily', at: '09:00', account: 'work' })
    await act.queueAdd('demo', 'item_7', 'do the thing', { when: 'next' })
    await act.queueCancel('sched-1')
    expect(calls).toEqual([
      ['/api/queue/preview?project=demo&when=daily&at=09%3A00&account=work', undefined, undefined],
      ['/api/queue', 'POST', '{"project":"demo","ref":"item_7","title":"do the thing","when":"next"}'],
      ['/api/queue?id=sched-1', 'DELETE', undefined],
    ])
  })

  it('undoes a queued start once', async () => {
    const act = fixtureSource().actions
    const e = await act.queueAdd('demo', 'item_7', 'do the thing', { when: 'next' })
    await expect(act.queueAdd('demo', 'item_7', 'do the thing', { when: 'now' })).rejects.toThrow('already queued')
    expect(await undoQueued(act, e.id)).toBe('Removed from the queue')
    expect(await undoQueued(act, e.id)).toBe('Too late to undo: it left the queue')
  })
})
