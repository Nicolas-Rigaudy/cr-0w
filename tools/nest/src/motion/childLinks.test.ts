import { describe, expect, it } from 'vitest'
import { childIdOf, childrenOf, linksOf, packetDown } from './childLinks'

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
  // item_449 AC4: the picked tag names the id child_send takes.
  it('finds the child id of a Desk unit', () => {
    const kids = childrenOf({ children: [
      { id: 'h-1', kind: 'session', live: true, launch_pid: 5151, conversation_id: 'c1' },
      { id: 'h-2', kind: 'session', live: false, launch_pid: 6161 },
      { id: 'run-9', kind: 'run', live: true },
    ] })
    const unit = (kind: string, ref: string) => ({ kind, source: { ref } })
    expect(childIdOf(unit('session', '5151'), kids)).toBe('h-1')
    expect(childIdOf(unit('session', '42'), kids, 'c1')).toBe('h-1')
    expect(childIdOf(unit('session', '6161'), kids)).toBeUndefined()
    expect(childIdOf(unit('run', 'run-9'), kids)).toBe('run-9')
    expect(childIdOf(unit('mr', '5151'), kids)).toBeUndefined()
  })
})
