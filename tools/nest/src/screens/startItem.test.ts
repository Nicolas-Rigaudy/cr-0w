import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../data/api'
import { fixtureSource } from '../data/fixtures'
import { itemConfirm } from './startItem'

describe('start an item (item_330)', () => {
  it('shows the exact prompt, starts it and opens the session', async () => {
    const act = fixtureSource().actions
    const p = await act.itemPrompt('demo', 'item_7_do_the_thing')
    const said: string[] = []
    const opened: string[] = []
    const refresh = vi.fn(async () => {})
    const start = vi.spyOn(act, 'startItem')
    const c = itemConfirm(act, p, refresh, (s) => said.push(s.text), (t) => opened.push(t))
    expect(c.title).toBe('Start item_7')
    expect(c.quote).toBe(p.prompt)
    expect(c.quote).toContain('Build item_7 (do the thing) from its backlog doc logics/backlog/item_7_do_the_thing.md')
    expect(c.pick).toEqual({})
    await c.run('spare')
    expect(start).toHaveBeenCalledWith('demo', 'item_7_do_the_thing', 'spare')
    expect(opened).toHaveLength(1)
    expect(said[0]).toContain('item_7 In progress')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('auto account by default; a refusal refreshes and rethrows', async () => {
    const act = fixtureSource().actions
    const p = await act.itemPrompt('demo', 'item_7_x')
    const start = vi.spyOn(act, 'startItem')
    await itemConfirm(act, p, async () => {}, () => {}, () => {}).run()
    expect(start).toHaveBeenCalledWith('demo', 'item_7_x', undefined)
    const refresh = vi.fn(async () => {})
    const busy = { ...act, startItem: async () => { throw new ApiError(409, 'item_7 is Done') } }
    await expect(itemConfirm(busy, p, refresh, () => {}).run()).rejects.toThrow('item_7 is Done')
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
