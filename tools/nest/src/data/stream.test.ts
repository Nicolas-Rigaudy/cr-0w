import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed } from './feed'
import { fixtureSource } from './fixtures'
import type { DataSource } from './source'
import { listen } from './stream'
import type { SectionName } from './types'

// Counts the reads of a fixture source per endpoint.
function counted() {
  const base = fixtureSource()
  const calls: string[] = []
  const src: DataSource = {
    ...base,
    missions: () => { calls.push('missions'); return base.missions() },
    inbox: () => { calls.push('inbox'); return base.inbox() },
    agenda: () => { calls.push('today'); return base.agenda() },
    section: (n: SectionName) => { calls.push(n); return base.section(n) },
  }
  return { src, calls }
}

describe('feed with stream events (item_378)', () => {
  it('a sections event reads only the named sections', async () => {
    const { src, calls } = counted()
    const refresh = feed(src, () => {})
    await refresh()
    expect(calls).toContain('missions')
    calls.length = 0
    await refresh(['dispatch', 'inbox'])
    expect(calls.sort()).toEqual(['dispatch', 'inbox'])
  })

  it('a plain refresh still reads everything', async () => {
    const { src, calls } = counted()
    const refresh = feed(src, () => {})
    await refresh()
    calls.length = 0
    await refresh()
    expect(calls).toEqual(expect.arrayContaining(['missions', 'inbox', 'today', 'dispatch', 'sessions']))
  })

  it('the first read is full even when an event names one section', async () => {
    const { src, calls } = counted()
    const refresh = feed(src, () => {})
    await refresh(['inbox'])
    expect(calls).toEqual(expect.arrayContaining(['missions', 'inbox', 'dispatch']))
  })

  it('events that wait behind a read are read together once', async () => {
    const { src, calls } = counted()
    const refresh = feed(src, () => {})
    await refresh()
    calls.length = 0
    const first = refresh(['inbox'])
    const a = refresh(['dispatch'])
    const b = refresh(['sessions'])
    await Promise.all([first, a, b])
    expect(calls.sort()).toEqual(['dispatch', 'inbox', 'sessions'])
  })

  it('a changed inbox reaches the snapshot', async () => {
    const base = fixtureSource()
    let inbox = await base.inbox()
    const src: DataSource = { ...base, inbox: async () => inbox }
    const seen: number[] = []
    const refresh = feed(src, (s) => seen.push(s.inbox.length))
    await refresh()
    inbox = [...inbox, { ...inbox[0], id: 'new-row' }]
    await refresh(['inbox'])
    expect(seen.at(-1)).toBe(seen[0] + 1)
  })

  it('a failing read after a stream error shows down, the next hello recovers', async () => {
    const base = fixtureSource()
    let up = true
    const src: DataSource = { ...base, missions: async () => { if (!up) throw new Error('core down'); return base.missions() } }
    const downs: boolean[] = []
    const refresh = feed(src, (s) => downs.push(s.down))
    await refresh()
    up = false
    await refresh() // the stream error handler
    up = true
    await refresh() // hello on reconnect
    expect(downs).toEqual([false, true, false])
  })
})

// A scripted EventSource.
class FakeES extends EventTarget {
  static all: FakeES[] = []
  readyState = 0
  onerror: (() => void) | null = null
  closed = false
  constructor(readonly url: string) {
    super()
    FakeES.all.push(this)
  }
  close() { this.closed = true; this.readyState = 2 }
  emit(type: string, data = '{}') { this.readyState = 1; this.dispatchEvent(new MessageEvent(type, { data })) }
  fail(final: boolean) { this.readyState = final ? 2 : 0; this.onerror?.() }
}
const open = (u: string) => new FakeES(u) as unknown as EventSource

describe('listen', () => {
  afterEach(() => { FakeES.all = []; vi.useRealTimers() })

  it('passes hello and section names on', () => {
    const on = { hello: vi.fn(), sections: vi.fn(), error: vi.fn() }
    const close = listen('/api/stream', on, { open })
    const es = FakeES.all[0]
    es.emit('hello')
    es.emit('sections', '{"sections":["inbox","dispatch"]}')
    es.emit('sections', 'not json')
    expect(on.hello).toHaveBeenCalledOnce()
    expect(on.sections).toHaveBeenCalledExactlyOnceWith(['inbox', 'dispatch'])
    close()
    expect(es.closed).toBe(true)
  })

  it('reopens after a final error with a growing delay, and stops on close', () => {
    vi.useFakeTimers()
    const on = { hello: vi.fn(), sections: vi.fn(), error: vi.fn() }
    const close = listen('/api/stream', on, { open, backoff: [100, 400] })
    FakeES.all[0].fail(false) // the browser retries by itself
    expect(on.error).toHaveBeenCalledOnce()
    expect(FakeES.all).toHaveLength(1)
    FakeES.all[0].fail(true)
    vi.advanceTimersByTime(99)
    expect(FakeES.all).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(FakeES.all).toHaveLength(2)
    FakeES.all[1].fail(true)
    vi.advanceTimersByTime(399)
    expect(FakeES.all).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(FakeES.all).toHaveLength(3)
    FakeES.all[2].emit('hello') // open again: the delay starts over
    FakeES.all[2].fail(true)
    vi.advanceTimersByTime(100)
    expect(FakeES.all).toHaveLength(4)
    FakeES.all[3].fail(true)
    close()
    vi.advanceTimersByTime(1000)
    expect(FakeES.all).toHaveLength(4)
  })
})
