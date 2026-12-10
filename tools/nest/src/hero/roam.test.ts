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
