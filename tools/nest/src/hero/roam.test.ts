import { describe, expect, it } from 'vitest'
import { changed, cue, isNight, lookAt, mrGreen, onCue, onReact, quotaDrop, react, restFor, stopFor } from './roam'

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height })

describe('roaming head cues', () => {
  it('fires only on a change after the first sighting', () => {
    const seen = new Map<string, string>()
    expect(changed(seen, 'r1', 'started')).toBe(false)
    expect(changed(seen, 'r1', 'started')).toBe(false)
    expect(changed(seen, 'r1', 'failed')).toBe(true)
  })
  it('hands a cue to every listener, none without a target', () => {
    const got: string[] = []
    const off = onCue((c) => got.push(c.kind))
    cue('fail', {} as Element); cue('ask', null)
    off(); cue('inbox', {} as Element)
    expect(got).toEqual(['fail'])
  })
  it('stops beside a row and under a nav link', () => {
    expect(stopFor('fail', box(0, 100, 400, 40), 100, 80)).toEqual({ x: 382, y: 80 })
    expect(stopFor('inbox', box(500, 10, 60, 20), 100, 80)).toEqual({ x: 490, y: 36 })
  })
  it('rests by Moving while sessions run, else bottom right', () => {
    expect(restFor(box(0, 200, 460, 300), 1440, 900, 100, 80)).toEqual({ x: 405, y: 180 })
    expect(restFor(null, 1440, 900, 100, 80)).toEqual({ x: 1332, y: 760 })
  })
})

describe('dock and leave', () => {
  it('docks centred on the strip', async () => {
    const { dockFor } = await import('./roam')
    expect(dockFor({ left: 1400, top: 56, right: 1440, bottom: 900, width: 40, height: 844 }, 180)).toEqual({ x: 1330, y: 64 })
  })
  it('grows into the rail head slot from its top centre', async () => {
    const { slotFor } = await import('./roam')
    expect(slotFor({ left: 1100, top: 80, right: 1440, bottom: 400, width: 340, height: 320 }, 180)).toEqual({ x: 1180, y: 80, scale: 340 / 180 })
  })
  it('starts from the last rail head box only while it is fresh', async () => {
    const { keepSlot, takeSlot } = await import('./roam')
    const r = { left: 1, top: 2, right: 3, bottom: 4, width: 2, height: 2 }
    keepSlot(r, 1000)
    expect(takeSlot(1000, 1500)).toEqual(r)
    expect(takeSlot(1000, 1500)).toBe(null)
    keepSlot(r, 1000)
    expect(takeSlot(1000, 2500)).toBe(null)
  })
})

describe('needs you first', () => {
  it('picks the most urgent want, first one on a tie', async () => {
    const { topWant, RANK } = await import('./roam')
    const ws = [
      { kind: 'inbox' as const, rank: RANK.inbox, key: 'i' },
      { kind: 'ask' as const, rank: RANK.mr, key: 'm' },
      { kind: 'ask' as const, rank: RANK.other, key: 'o' },
      { kind: 'ask' as const, rank: RANK.mr, key: 'm2' },
    ]
    expect(topWant(ws)?.key).toBe('m')
    expect(topWant([])).toBe(null)
  })
  it('points once, again after the repeat, never once seen', async () => {
    const { Nag, REPEAT_MS } = await import('./roam')
    const n = new Nag()
    expect(n.due('a', 0)).toBe(true)
    expect(n.due('a', 1000)).toBe(false)
    expect(n.due('a', REPEAT_MS)).toBe(true)
    n.pointed('b', 0)
    expect(n.due('b', 10)).toBe(false)
    n.see('a')
    expect(n.due('a', REPEAT_MS * 5)).toBe(false)
  })
})

describe('small reactions', () => {
  it('presents on a pipeline turning green or a new merge, not on the first look', () => {
    const seen = new Map<string, string>()
    const a = { url: 'u1', ref: '!1', pipeline: 'running' }
    expect(mrGreen(seen, [a], [{ url: 'old', ref: '!0', pipeline: 'passed' }])).toBe(false)
    expect(mrGreen(seen, [a], [])).toBe(false)
    expect(mrGreen(seen, [{ ...a, pipeline: 'passed' }], [])).toBe(true)
    expect(mrGreen(seen, [{ ...a, pipeline: 'passed' }], [])).toBe(false)
    expect(mrGreen(seen, [], [{ url: 'u2', ref: '!2', pipeline: 'passed' }])).toBe(true)
    expect(mrGreen(seen, [], [{ url: 'u2', ref: '!2', pipeline: 'passed' }])).toBe(false)
  })
  it('flags an account once when its quota drops under 15% left', () => {
    const seen = new Map<string, boolean>()
    expect(quotaDrop(seen, [{ account: 'a', h: 10 }])).toBe(null)
    expect(quotaDrop(seen, [{ account: 'a', h: 40 }, { account: 'b', h: 50 }])).toBe(null)
    expect(quotaDrop(seen, [{ account: 'a', h: 12 }, { account: 'b', h: 50 }])).toBe('a')
    expect(quotaDrop(seen, [{ account: 'a', h: 8 }, { account: 'b', h: 50 }])).toBe(null)
  })
  it('sends reactions to listeners', () => {
    const got: string[] = []
    const off = onReact((r) => got.push(r.kind))
    react('nod'); off(); react('present')
    expect(got).toEqual(['nod'])
  })
  it('knows night hours and aims the eyes within bounds', () => {
    expect(isNight(new Date(2026, 11, 10, 23))).toBe(true)
    expect(isNight(new Date(2026, 11, 10, 6))).toBe(true)
    expect(isNight(new Date(2026, 11, 10, 7))).toBe(false)
    expect(lookAt(10000, 0, 0, 0).yaw).toBe(24)
    expect(lookAt(0, -10000, 0, 0).pitch).toBe(-7)
  })
})
