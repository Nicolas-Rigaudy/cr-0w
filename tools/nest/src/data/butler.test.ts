import { describe, expect, it } from 'vitest'
import { apiButler, fixtureButler, isStop } from './butler'

describe('butler clear (item_259 follow-up)', () => {
  it('posts to /clear with the CSRF header and returns the view', async () => {
    const calls: [string, RequestInit | undefined][] = []
    const api = apiButler('/api', async (i, init) => {
      calls.push([i, init])
      return new Response(JSON.stringify({ conv: 'main', messages: [], busy: false, last: 9, cleared: 9 }), { status: 200 })
    })
    const v = await api.clear('main')
    expect(calls[0][0]).toBe('/api/butler/main/clear')
    expect(calls[0][1]?.method).toBe('POST')
    expect((calls[0][1]?.headers as Record<string, string>)['X-Crow']).toBe('1')
    expect(v.cleared).toBe(9)
  })

  it('fixture: clear empties the view and seqs keep growing', async () => {
    const now = new Date('2026-11-20T10:00:00Z')
    const api = fixtureButler(now, [{ seq: 1, ts: now.toISOString(), role: 'you', text: 'hi' }])
    const v = await api.clear('main')
    expect(v.messages).toEqual([])
    expect(v.cleared).toBe(2)
    const m = await api.say('main', 'again', 'nest')
    expect(m.seq).toBe(3)
    expect((await api.get('main', 0)).messages.map((x) => x.seq)).toEqual([3])
  })
})

describe('butler permission asks (item_253)', () => {
  it('posts the tap to /ask/<id> with the CSRF header', async () => {
    const calls: [string, RequestInit | undefined][] = []
    const api = apiButler('/api', async (i, init) => {
      calls.push([i, init])
      return new Response('{"ok":true}', { status: 200 })
    })
    await api.answer('main', 'ab12', false)
    expect(calls[0][0]).toBe('/api/butler/main/ask/ab12')
    expect(calls[0][1]?.method).toBe('POST')
    expect((calls[0][1]?.headers as Record<string, string>)['X-Crow']).toBe('1')
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({ allow: false })
  })

  it('sends question answers as answers, not allow (item_474)', async () => {
    const calls: [string, RequestInit | undefined][] = []
    const api = apiButler('/api', async (i, init) => {
      calls.push([i, init])
      return new Response('{"ok":true}', { status: 200 })
    })
    await api.answer('main', 'q1', true, [[1], { other: 'Docs', options: [0] }])
    expect(calls[0][0]).toBe('/api/butler/main/ask/q1')
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({ answers: [[1], { other: 'Docs', options: [0] }] })
  })

  it('a second tap fails like core does', async () => {
    const api = apiButler('/api', async () => new Response('{"error":"no open ask with this id"}', { status: 409 }))
    await expect(api.answer('main', 'x', true)).rejects.toThrow('no open ask')
  })

  it('fixture: an answered ask leaves the view with a note', async () => {
    const now = new Date('2026-12-01T10:00:00Z')
    const ts = now.toISOString()
    const api = fixtureButler(now, [], [{ id: 'a1', tool: 'Bash', text: 'git push origin main', ts, expires: ts }])
    expect((await api.get('main', 0)).asks?.map((a) => a.text)).toEqual(['git push origin main'])
    await api.answer('main', 'a1', true)
    const v = await api.get('main', 0)
    expect(v.asks).toEqual([])
    expect(v.messages.at(-1)?.text).toBe('Allowed: git push origin main')
  })
})

describe('butler stop', () => {
  it('posts to /interrupt with the CSRF header', async () => {
    const calls: [string, RequestInit | undefined][] = []
    const api = apiButler('/api', async (i, init) => {
      calls.push([i, init])
      return new Response(JSON.stringify({ conv: 'main', messages: [], busy: true, last: 3 }), { status: 200 })
    })
    await api.interrupt!('main')
    expect(calls[0][0]).toBe('/api/butler/main/interrupt')
    expect(calls[0][1]?.method).toBe('POST')
    expect((calls[0][1]?.headers as Record<string, string>)['X-Crow']).toBe('1')
  })

  it('reads a typed /stop, and nothing else, as a stop', () => {
    expect([' /stop ', '/STOP', '/stop it', 'stop'].map(isStop)).toEqual([true, true, false, false])
  })
})
