import { describe, expect, it } from 'vitest'
import type { InboxItem } from '../data/types'
import { answerable, current, pickLead } from './answer'

const row = (id: string, version: number, state: InboxItem['state'] = 'open', type: InboxItem['type'] = 'choice'): InboxItem => ({
  id, mission: 'm1', kind: 'build', project: 'p', type, source: 'questions', version, file: '', ask: id,
  verbs: ['answer'], blocking: true, artifacts: [], state, created: '', answered: null,
})

describe('current', () => {
  it('returns the asked row while it is open', () => {
    const asked = row('m1/v1/q1', 1)
    expect(current([asked], asked)).toBe(asked)
  })

  it('moves to the same question on the newest version', () => {
    const asked = row('m1/v1/q1', 1)
    const v2 = row('m1/v2/q1', 2)
    const v3 = row('m1/v3/q1', 3)
    const other = row('m1/v3/q2', 3)
    expect(current([row('m1/v1/q1', 1, 'answered'), v2, other, v3], asked)).toBe(v3)
  })

  it('matches the version row by its empty question and skips fyi rows', () => {
    const asked = row('m1/v1', 1)
    expect(current([row('m1/v2', 2, 'open', 'fyi')], asked)).toBeUndefined()
    const v2 = row('m1/v2', 2)
    expect(current([v2, row('m1/v2/q1', 2)], asked)).toBe(v2)
  })

  it('returns nothing once the question is closed everywhere', () => {
    const asked = row('m1/v1/q1', 1)
    expect(current([row('m1/v1/q1', 1, 'answered'), row('m1/v2/q1', 2, 'dropped')], asked)).toBeUndefined()
  })
})

describe('crow ask rows', () => {
  const ask: InboxItem = { ...row('ask/20261202-125843-b03aa7', 0), mission: '', kind: 'ask', source: 'ask', file: 'ask.json' }

  it('answers a crow ask with no mission, a mission row only with its mission', () => {
    expect(answerable(ask, undefined)).toBe(true)
    expect(answerable(row('m1/v1/q1', 1), undefined)).toBe(false)
    expect(answerable(undefined, undefined)).toBe(false)
  })

  it('sends the option number for an ask, the question and label for a mission row', () => {
    expect(pickLead(ask, 'q1', '2', 'Teal')).toBe('2')
    expect(pickLead(row('m1/v1/q1', 1), 'q1', 'B', 'Teal')).toBe('q1: B (Teal)')
    expect(pickLead(row('m1/v1', 1), undefined, 'A')).toBe('pick: A')
  })
})

describe('AFK decision rows (item_353)', () => {
  const afk: InboxItem = { ...row('afk:2026-12-02:cr-0w:1', 0), mission: '', kind: 'afk', source: 'afk', file: 'decisions-2026-12-02.md' }

  it('answers an AFK decision with the option number alone', () => {
    expect(answerable(afk, undefined)).toBe(true)
    expect(pickLead(afk, 'afk:2026-12-02:cr-0w:1', '2', 'B')).toBe('2')
  })
})
