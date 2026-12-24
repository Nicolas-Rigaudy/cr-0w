import { describe, expect, it } from 'vitest'
import { apiActions, ApiError } from './api'

// A fake core that records each POST and answers with the given status and body.
function core(status = 200, reply: unknown = { ok: true }) {
  const sent: Array<{ url: string; body: unknown; csrf: string | null }> = []
  const get = async (url: string, init?: RequestInit) => {
    sent.push({ url, body: init?.body ? JSON.parse(init.body as string) : undefined, csrf: new Headers(init?.headers).get('X-Crow') })
    return new Response(JSON.stringify(reply), { status, headers: { 'Content-Type': 'application/json' } })
  }
  return { get, sent }
}

describe('queue actions', () => {
  it('retries and dismisses a failed start on the queue routes (item_555)', async () => {
    const { get, sent } = core()
    const act = apiActions('/api', get)
    expect((await act.queueRetry('q-1')).ok).toBe(true)
    expect((await act.queueDismiss('q-1')).message).toBe('removed from the queue')
    expect(sent.map((x) => x.url)).toEqual(['/api/queue/retry?id=q-1', '/api/queue/dismiss?id=q-1'])
  })
  it('says a dismissed daily start stays queued', async () => {
    const act = apiActions('/api', core(200, { id: 'q-1', when: 'daily' }).get)
    expect((await act.queueDismiss('q-1')).message).toBe('dismissed, starts again on its next day')
  })
})

describe('mission actions', () => {
  it('posts answer, stop and cancel on the mission routes', async () => {
    const { get, sent } = core()
    const act = apiActions('/api', get)
    await act.missionAnswer('20261109-a b', '20261109-a b/v2/q1', 'approve', '  ', 2)
    await act.missionAnswer('m1', 'm1/v1', 'answer', 'use plan B', 1)
    await act.missionStop('m1')
    await act.missionCancel('m1')
    await act.missionCancel('m1', 'not needed')
    await act.missionMove('m1', 2)
    await act.missionMove('m1', 'up')
    await act.missionNext('m1')
    await act.missionStart('m1')
    expect(sent).toEqual([
      { url: '/api/missions/20261109-a%20b/answer', body: { item: '20261109-a b/v2/q1', verb: 'approve', version: 2 }, csrf: '1' },
      { url: '/api/missions/m1/answer', body: { item: 'm1/v1', verb: 'answer', text: 'use plan B', version: 1 }, csrf: '1' },
      { url: '/api/missions/m1/stop', body: undefined, csrf: '1' },
      { url: '/api/missions/m1/cancel', body: undefined, csrf: '1' },
      { url: '/api/missions/m1/cancel', body: { reason: 'not needed' }, csrf: '1' },
      { url: '/api/missions/m1/move', body: { to: 2 }, csrf: '1' },
      { url: '/api/missions/m1/move', body: { dir: 'up' }, csrf: '1' },
      { url: '/api/missions/m1/next', body: undefined, csrf: '1' },
      { url: '/api/missions/m1/start', body: undefined, csrf: '1' },
    ])
  })

  it('posts a reply to a mission with no row on its reply route (item_461)', async () => {
    const { get, sent } = core()
    await apiActions('/api', get).missionReply('20261109-a b', 'keep the second provider', 1)
    expect(sent).toEqual([{ url: '/api/missions/20261109-a%20b/reply', body: { text: 'keep the second provider', version: 1 }, csrf: '1' }])
  })

  it('keeps the slashes of an inbox row id when hiding it', async () => {
    const { get, sent } = core()
    await apiActions('/api', get).inboxHide('20261109-x y/v3/pick?')
    expect(sent[0].url).toBe('/api/inbox/20261109-x%20y/v3/pick%3F/hide')
  })

  it('sends the question on screen with an AFK answer and hide (item_549)', async () => {
    const { get, sent } = core()
    const act = apiActions('/api', get)
    await act.decisionAnswer('afk:2026-12-23:cr-0w:1', '2', 'go', 'Old?')
    await act.inboxHide('afk:2026-12-23:cr-0w:1', 'Old?')
    await act.inboxHide('m1/v1')
    expect(sent.map((s) => s.body)).toEqual([{ option: '2', note: 'go', question: 'Old?' }, { question: 'Old?' }, undefined])
  })

  it('throws a 409 with the core message on a stale version', async () => {
    const { get } = core(409, { error: 'version 1 is older than 2' })
    const err = await apiActions('/api', get).missionAnswer('m1', 'm1/v1', 'answer', '', 1).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(409)
    expect((err as ApiError).message).toBe('version 1 is older than 2')
  })
})
