import { describe, expect, it } from 'vitest'
import { ApiError } from './api'
import { actionStore, HOLD_MS } from './useAction'

type Rows = { id: string; state: string }[]
const rows: Rows = [{ id: 'a', state: 'open' }, { id: 'b', state: 'open' }]
const close = (id: string) => (v: Rows) => v.map((r) => (r.id === id ? { ...r, state: 'closed' } : r))

// A call the test answers by hand.
function gate<T>() {
  let open!: (v: T) => void
  let fail!: (e: unknown) => void
  const p = new Promise<T>((res, rej) => { open = res; fail = rej })
  return { p, open, fail }
}

describe('actionStore', () => {
  it('applies the patch at the click, before the call answers', () => {
    const s = actionStore<Rows>(() => {})
    const g = gate<{ ok: boolean }>()
    void s.run('a', () => g.p, { patch: close('a') })
    expect(s.view(rows)[0].state).toBe('closed')
    expect(s.pending('a')).toBe(true)
    expect(s.pending('b')).toBe(false)
  })

  it('confirms: refreshes once, then drops the patch', async () => {
    let n = 0
    const s = actionStore<Rows>(() => { n += 1 })
    const ok = await s.run('a', async () => ({ ok: true }), { patch: close('a') })
    expect(ok).toBe(true)
    expect(n).toBe(1)
    expect(s.pending('a')).toBe(false)
    expect(s.view(rows)).toBe(rows)
  })

  it('reverts on a refused reply and keeps the message', async () => {
    const s = actionStore<Rows>(() => {})
    const ok = await s.run('a', async () => ({ ok: false, message: 'session is gone' }), { patch: close('a') })
    expect(ok).toBe(false)
    expect(s.view(rows)[0].state).toBe('open')
    expect(s.error('a')).toBe('session is gone')
    expect(s.error()).toBe('session is gone')
    expect(s.pending('a')).toBe(false)
  })

  it('reverts on a thrown error; a 409 refetches', async () => {
    let n = 0
    const s = actionStore<Rows>(() => { n += 1 })
    const ok = await s.run('a', async () => { throw new ApiError(409, 'prompt changed') }, { patch: close('a') })
    expect(ok).toBe(false)
    expect(s.error('a')).toBe('prompt changed')
    expect(s.view(rows)[0].state).toBe('open')
    expect(n).toBe(1)
  })

  it('ignores a second click on a pending id', async () => {
    const s = actionStore<Rows>(() => {})
    const g = gate<{ ok: boolean }>()
    let calls = 0
    const call = () => { calls += 1; return g.p }
    const first = s.run('a', call, { patch: close('a') })
    expect(await s.run('a', call)).toBe(false)
    expect(calls).toBe(1)
    g.open({ ok: true })
    expect(await first).toBe(true)
    // Once settled the id takes clicks again.
    expect(await s.run('a', async () => ({ ok: true }))).toBe(true)
  })

  it('keeps the patch over a poll that lands during the call', () => {
    const s = actionStore<Rows>(() => {})
    const g = gate<{ ok: boolean }>()
    void s.run('a', () => g.p, { patch: close('a') })
    // A poll brings fresh rows that still show the old state.
    const polled: Rows = [{ id: 'a', state: 'open' }, { id: 'b', state: 'open' }, { id: 'c', state: 'open' }]
    s.settle(polled)
    const v = s.view(polled)
    expect(v[0].state).toBe('closed')
    expect(v).toHaveLength(3)
  })

  it('with until, holds the patch until the data shows it', async () => {
    const s = actionStore<Rows>(() => {})
    await s.run('a', async () => ({ ok: true }), { patch: close('a'), until: (v) => v[0].state === 'closed' })
    expect(s.pending('a')).toBe(true)
    s.settle(rows)
    expect(s.view(rows)[0].state).toBe('closed')
    s.settle(close('a')(rows))
    expect(s.pending('a')).toBe(false)
  })

  it('with until, lets go after the hold', async () => {
    let t = 1000
    const s = actionStore<Rows>(() => {}, () => t)
    await s.run('a', async () => ({ ok: true }), { patch: close('a'), until: () => false })
    t += HOLD_MS + 1
    s.settle(rows)
    expect(s.pending('a')).toBe(false)
  })

  it('runs done only on success and tells subscribers', async () => {
    const s = actionStore<Rows>(() => {})
    let done = 0
    let told = 0
    s.subscribe(() => { told += 1 })
    await s.run('a', async () => ({ ok: false, message: 'no' }), { done: () => { done += 1 } })
    await s.run('b', async () => ({ ok: true }), { done: () => { done += 1 } })
    expect(done).toBe(1)
    expect(told).toBeGreaterThan(0)
    s.clear()
    expect(s.error('a')).toBe('')
  })
})
