import { describe, expect, it } from 'vitest'
import { childrenOf, linksOf, packetDown } from './childLinks'

describe('child links', () => {
  const data = { children: [
    { id: 'r1', parent_session: 's1', state: 'started', updated_at: 't1', last_event: 'started' },
    { id: 'r2', parent_session: null, state: 'done' },
    null,
  ] }
  it('links runs to the session that opened them', () => {
    expect(linksOf(childrenOf(data))).toEqual([{ parent: 's1', child: 'r1', stamp: 't1|started|started', state: 'started' }])
  })
  it('reads a missing section as no children', () => {
    expect(childrenOf(null)).toEqual([])
    expect(childrenOf({})).toEqual([])
  })
  it('sends a start down and an outcome back up', () => {
    expect(packetDown('started')).toBe(true)
    expect(packetDown('done')).toBe(false)
  })
})
