import { describe, expect, it } from 'vitest'
import { diffFacts, emit, firstOfEach, onEvent, refreshDue, type Facts } from './events'

const base: Facts = { sessions: ['s1'], runs: { r1: 'working', r2: 'queued' }, mine: ['m1'], merged: [], answered: ['a1'], mail: ['x1'], down: false }

describe('app events (item_420 S3)', () => {
  it('the first snapshot is no change', () => {
    expect(diffFacts(null, base)).toEqual([])
  })

  it('finds each kind of change', () => {
    const next: Facts = { sessions: ['s1', 's2'], runs: { r1: 'done', r2: 'working', r3: 'queued' }, mine: ['m1', 'm2'], merged: [], answered: ['a1', 'a2'], mail: ['x1', 'x2'], down: false }
    expect(diffFacts(base, next)).toEqual([
      { kind: 'run', key: 'r1', ok: true },
      { kind: 'run', key: 'r2' },
      { kind: 'dispatch', key: 'r3' },
      { kind: 'mr', key: 'm2' },
      { kind: 'launch', key: 's2' },
      { kind: 'answered', key: 'a2' },
      { kind: 'mail', key: 'x2' },
    ])
  })

  it('a failed run ends not ok; a merged MR is merged, not opened', () => {
    const next = { ...base, runs: { r1: 'failed', r2: 'queued' }, mine: [], merged: ['m1'] }
    expect(diffFacts(base, next)).toEqual([{ kind: 'run', key: 'r1', ok: false }, { kind: 'mr', key: 'm1', ok: true }])
  })

  it('a section that loads late is not all new', () => {
    const late: Facts = { ...base, sessions: null, runs: null, mine: null, merged: null, mail: null }
    expect(diffFacts(late, base)).toEqual([])
  })

  it('going down is the only change; coming back is none', () => {
    const down = { ...base, sessions: ['s9'], down: true }
    expect(diffFacts(base, down)).toEqual([{ kind: 'down' }])
    expect(diffFacts(down, base)).toEqual([])
  })

  it('keeps one change per kind', () => {
    expect(firstOfEach([{ kind: 'mail', key: 'a' }, { kind: 'mail', key: 'b' }, { kind: 'mr', key: 'c' }])).toEqual([{ kind: 'mail', key: 'a' }, { kind: 'mr', key: 'c' }])
  })

  it('refresh at most once a minute', () => {
    expect(refreshDue(0, 59_999)).toBe(false)
    expect(refreshDue(0, 60_000)).toBe(true)
  })

  it('the bus reaches subscribers until they leave', () => {
    const got: string[] = []
    const off = onEvent((e) => got.push(e.kind))
    emit({ kind: 'theme' })
    off()
    emit({ kind: 'route' })
    expect(got).toEqual(['theme'])
  })
})
