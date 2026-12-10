import { describe, expect, it } from 'vitest'
import { changed, cue, onCue, restFor, stopFor } from './roam'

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
