import { afterEach, describe, expect, it } from 'vitest'
import { MAX_REPORTS, REPEAT_MS, apiClientErrors, errorText, listenClientErrors, reportClientError, setClientErrorSink, type ClientError } from './clientErrors'

describe('client errors (item_380)', () => {
  afterEach(() => setClientErrorSink(null))

  it('sends nothing without a sink (fixtures, tests)', () => {
    expect(reportClientError({ kind: 'render', message: 'boom' })).toBe(false)
  })

  it('sends a report once per repeat window and caps a page load', () => {
    const got: ClientError[] = []
    let now = 0
    setClientErrorSink((ev) => { got.push(ev) }, () => now)
    expect(reportClientError({ kind: 'render', screen: 'Desk', message: 'boom' })).toBe(true)
    expect(reportClientError({ kind: 'render', screen: 'Desk', message: 'boom' })).toBe(false)
    now += REPEAT_MS
    expect(reportClientError({ kind: 'render', screen: 'Desk', message: 'boom' })).toBe(true)
    for (let i = 0; i < MAX_REPORTS * 2; i++) reportClientError({ kind: 'error', message: `e${i}` })
    expect(got).toHaveLength(MAX_REPORTS)
    expect(got[0]).toEqual({ kind: 'render', screen: 'Desk', message: 'boom' })
  })

  it('never throws into the app when the send fails', () => {
    setClientErrorSink(() => { throw new Error('offline') })
    expect(reportClientError({ kind: 'error', message: 'x' })).toBe(true)
    setClientErrorSink(() => Promise.reject(new Error('offline')))
    expect(reportClientError({ kind: 'error', message: 'y' })).toBe(true)
  })

  it('posts to core with the CSRF header', async () => {
    const calls: [string, RequestInit][] = []
    const send = apiClientErrors('/api', (async (i: string, init: RequestInit) => { calls.push([i, init]); return new Response('{}') }) as typeof fetch)
    await send({ kind: 'render', screen: 'Desk', message: 'boom', path: '/desk', agent: 'test' })
    expect(calls[0][0]).toBe('/api/client-errors')
    expect(calls[0][1].method).toBe('POST')
    expect((calls[0][1].headers as Record<string, string>)['X-Crow']).toBe('1')
    expect(JSON.parse(calls[0][1].body as string)).toMatchObject({ kind: 'render', screen: 'Desk', message: 'boom', path: '/desk' })
  })

  it('hears uncaught errors and rejections', () => {
    const got: ClientError[] = []
    setClientErrorSink((ev) => { got.push(ev) })
    const on: Record<string, (e: unknown) => void> = {}
    listenClientErrors({ addEventListener: ((k: string, f: (e: unknown) => void) => { on[k] = f }) as Window['addEventListener'] })
    on.error({ error: new Error('handler threw'), message: 'handler threw' })
    on.unhandledrejection({ reason: 'fetch failed' })
    expect(got.map((e) => [e.kind, e.message])).toEqual([['error', 'handler threw'], ['rejection', 'fetch failed']])
  })

  it('reads any thrown value', () => {
    expect(errorText(new Error('a')).message).toBe('a')
    expect(errorText({ code: 1 }).message).toBe('{"code":1}')
    expect(errorText(undefined).message).toBe('undefined')
  })
})
