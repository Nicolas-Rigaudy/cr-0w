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
  it('leaves at once without a head, through the head otherwise', async () => {
    const { leave, onLeave } = await import('./roam')
    let n = 0
    leave(() => n++)
    expect(n).toBe(1)
    const off = onLeave((done) => { n += 10; done() })
    leave(() => n++)
    expect(n).toBe(12)
    off()
    leave(() => n++)
    expect(n).toBe(13)
  })
})
