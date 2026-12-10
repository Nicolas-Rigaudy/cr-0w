import { describe, expect, it } from 'vitest'
import { agentLine, apiSupervisor, askButtons, threadKey, threadsOf } from './frontDesk'


describe('agentLine', () => {
  it('reads the channel from attribute', () => {
    expect(agentLine('<channel source="cdx" from="crow">[crow] merge order?</channel>')).toEqual({ from: 'crow', text: 'merge order?' })
  })
  it('reads a bare [LABEL] prefix', () => {
    expect(agentLine('[supervisor] ship it')).toEqual({ from: 'supervisor', text: 'ship it' })
  })
  it('leaves the owner own words alone', () => {
    expect(agentLine('ship it')).toBeNull()
    expect(agentLine('see [this] file')).toBeNull()
  })
})

describe('askButtons', () => {
  it('puts the recommendation first as 0 and numbers the others from 1', () => {
    const b = askButtons({ id: 'a', question: 'q', options: ['Theme fix', 'Home screen', 'Hold both'], recommend: 2 })
    expect(b).toEqual([
      { n: 0, option: 2, label: 'Home screen', rec: true },
      { n: 1, option: 1, label: 'Theme fix', rec: false },
      { n: 2, option: 3, label: 'Hold both', rec: false },
    ])
  })
  it('numbers from 1 without a recommendation', () => {
    expect(askButtons({ id: 'a', question: 'q', options: ['A', 'B'] }).map((x) => x.n)).toEqual([1, 2])
  })
})

describe('threads', () => {
  it('keeps CR-0W first, then the supervisor, and no child', () => {
    expect(threadsOf(true).map(threadKey)).toEqual(['butler', 'supervisor'])
    expect(threadsOf(false).map(threadKey)).toEqual(['butler'])
  })
})

describe('apiSupervisor', () => {
  it('reads and replies on the supervisor routes', async () => {
    const calls: Array<[string, RequestInit | undefined]> = []
    const api = apiSupervisor('/api', async (u, init) => {
      calls.push([u, init])
      return new Response(JSON.stringify({ messages: [], last: 0, busy: false }), { status: 200 })
    })
    await api.get('supervisor', 7)
    await api.say('supervisor', 'hi', 'nest')
    expect(calls[0][0]).toBe('/api/supervisor?after=7')
    expect(calls[1][0]).toBe('/api/supervisor/say')
    expect(JSON.parse(String(calls[1][1]?.body))).toEqual({ text: 'hi', surface: 'nest' })
  })
  it('surfaces a disabled supervisor', async () => {
    const api = apiSupervisor('/api', async () => new Response(JSON.stringify({ error: 'supervisor disabled on this core' }), { status: 404 }))
    await expect(api.get('supervisor', 0)).rejects.toThrow('supervisor disabled')
  })
})
