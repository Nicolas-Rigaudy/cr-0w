import { describe, expect, it } from 'vitest'
import { apiPush, keyBytes, subscribeBody } from './push'

describe('push client (item_178)', () => {
  it('decodes the base64url VAPID key', () => {
    expect(Array.from(keyBytes('BAEC_-8'))).toEqual([4, 1, 2, 255, 239])
  })

  it('maps a browser subscription to the core body', () => {
    const body = subscribeBody({ endpoint: 'https://push.example/x', keys: { p256dh: 'P', auth: 'A' } }, 'x'.repeat(80))
    expect(body).toEqual({ endpoint: 'https://push.example/x', expirationTime: null, keys: { p256dh: 'P', auth: 'A' }, device: 'x'.repeat(60) })
    expect(() => subscribeBody({ endpoint: 'https://push.example/x' }, 'phone')).toThrow()
  })

  it('posts writes with the CSRF header and surfaces core errors', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const api = apiPush('/api', async (url, init) => {
      calls.push({ url, init })
      if (url.endsWith('/test')) return new Response(JSON.stringify({ error: 'push is off' }), { status: 503 })
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    })
    await api.settings({ quiet: { start: '22:00', end: '07:30' }, mute: ['mission'] })
    expect(calls[0].url).toBe('/api/push/settings')
    expect((calls[0].init?.headers as Record<string, string>)['X-Crow']).toBe('1')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ quiet: { start: '22:00', end: '07:30' }, mute: ['mission'] })
    await expect(api.test()).rejects.toMatchObject({ status: 503, message: 'push is off' })
  })
})
