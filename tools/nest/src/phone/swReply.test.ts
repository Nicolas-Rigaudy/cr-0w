import { describe, expect, it } from 'vitest'
import { canReply, handleClick, notificationActions, openUrl } from '../../public/sw-reply.js'

const row = { kind: 'ask', title: 'Plan waits', item: 'm1/v2/plan', mission: 'm1', version: 2, verbs: ['go', 'dig', 'no'], hard: false }

type Call = { url: string; init: RequestInit }
function recorder(status = 200) {
  const calls: Call[] = []
  const post = async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response('{}', { status })
  }
  return { calls, post }
}

describe('notification actions (item_316 AC1)', () => {
  it('maps verbs to at most two buttons, one-tap first', () => {
    expect(notificationActions({ ...row, verbs: ['answer', 'approve', 'no'] })).toEqual([
      { action: 'approve', title: 'Approve' },
      { action: 'answer', title: 'Answer' },
    ])
    expect(notificationActions({ ...row, verbs: ['answer', 'approve'] }, { max: 1 })).toEqual([{ action: 'approve', title: 'Approve' }])
  })

  it('asks for an inline reply on text verbs when the platform has one', () => {
    expect(notificationActions({ ...row, verbs: ['msg'] }, { textReply: true })).toEqual([
      { action: 'msg', title: 'Reply', type: 'text', placeholder: 'Reply' },
    ])
  })

  it('gives no answer button to verbs that need Nest', () => {
    expect(notificationActions({ ...row, verbs: ['pick', 'dig', 'abandon', 'no', 'change'] })).toEqual([])
  })
})

describe('hard-rule and non-mission items (item_316 AC2)', () => {
  it('has no answer button when hard is true or missing', () => {
    expect(notificationActions({ ...row, hard: true })).toEqual([])
    const { hard: _, ...noFlag } = row
    expect(canReply(noFlag)).toBe(false)
    expect(notificationActions(noFlag)).toEqual([])
  })

  it('has no answer button without a mission or a version', () => {
    expect(notificationActions({ ...row, mission: '' })).toEqual([])
    expect(notificationActions({ ...row, version: 0 })).toEqual([])
    expect(notificationActions(undefined)).toEqual([])
  })

  it('opens Nest on a hard item even if a verb action comes back', async () => {
    const r = recorder()
    expect(await handleClick({ action: 'go', data: { ...row, hard: true } }, r.post)).toEqual({ kind: 'open', url: '/inbox?item=m1%2Fv2%2Fplan' })
    expect(r.calls).toEqual([])
  })
})

describe('notification click', () => {
  it('answers a one-tap verb at the item version', async () => {
    const r = recorder()
    expect(await handleClick({ action: 'go', data: row }, r.post)).toEqual({ kind: 'answered' })
    expect(r.calls).toHaveLength(1)
    expect(r.calls[0].url).toBe('/api/missions/m1/answer')
    expect(r.calls[0].init.method).toBe('POST')
    expect((r.calls[0].init.headers as Record<string, string>)['X-Crow']).toBe('1')
    expect(JSON.parse(r.calls[0].init.body as string)).toEqual({ item: 'm1/v2/plan', verb: 'go', version: 2 })
  })

  it('sends the typed reply on a text verb', async () => {
    const r = recorder()
    const data = { ...row, verbs: ['answer'] }
    expect(await handleClick({ action: 'answer', reply: '  use plan B ', data }, r.post)).toEqual({ kind: 'answered' })
    expect(JSON.parse(r.calls[0].init.body as string)).toEqual({ item: 'm1/v2/plan', verb: 'answer', version: 2, text: 'use plan B' })
  })

  it('opens the item on a text verb with no reply field', async () => {
    const r = recorder()
    expect(await handleClick({ action: 'answer', reply: null, data: { ...row, verbs: ['answer'] } }, r.post)).toEqual({ kind: 'open', url: '/inbox?item=m1%2Fv2%2Fplan' })
    expect(r.calls).toEqual([])
  })

  it('opens the item when core says the version is stale (AC2)', async () => {
    const r = recorder(409)
    expect(await handleClick({ action: 'go', data: row }, r.post)).toEqual({ kind: 'open', url: '/inbox?item=m1%2Fv2%2Fplan' })
    expect(r.calls).toHaveLength(1)
  })

  it('opens the item on a network failure', async () => {
    const fail = async () => { throw new TypeError('offline') }
    expect(await handleClick({ action: 'go', data: row }, fail)).toEqual({ kind: 'open', url: '/inbox?item=m1%2Fv2%2Fplan' })
  })

  it('opens on a body tap, an Open action or a verb the item does not have', async () => {
    const r = recorder()
    expect((await handleClick({ action: '', data: row }, r.post)).kind).toBe('open')
    expect((await handleClick({ action: 'open', data: row }, r.post)).kind).toBe('open')
    expect((await handleClick({ action: 'approve', data: row }, r.post)).kind).toBe('open')
    expect(r.calls).toEqual([])
  })

  it('prefers a payload url and falls back to the Inbox', () => {
    expect(openUrl({ url: '/desk/m/m1' })).toBe('/desk/m/m1')
    expect(openUrl({ url: 'https://evil.example/' , item: 'x' })).toBe('/inbox?item=x')
    expect(openUrl(null)).toBe('/inbox')
  })
})
