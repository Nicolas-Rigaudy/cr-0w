import { describe, expect, it } from 'vitest'
import { liveChildren, supervisorStatus, type SupChild, type SupervisorView } from './supervisorCard'

const kid = (id: string, state: SupChild['state']): SupChild => ({ id, title: id, project: 'cr-0w', state, kind: 'run' })
const view = (o: Partial<SupervisorView>): SupervisorView => ({ alive: true, ownerAsks: 0, children: [], fixes: [], ...o })

describe('supervisorStatus', () => {
  it('two live children and no question read supervising 2, not needs you', () => {
    const s = supervisorStatus(view({ children: [kid('a', 'working'), kid('b', 'needs'), kid('c', 'done')] }))
    expect(s).toEqual({ state: 'supervising', mood: 'run', line: 'supervising 2' })
  })
  it('at rest is idle', () => {
    expect(supervisorStatus(view({})).line).toBe('idle')
  })
  it('only an owner question waits for you', () => {
    expect(supervisorStatus(view({ ownerAsks: 1, children: [kid('a', 'working')] }))).toMatchObject({ state: 'waiting', mood: 'ask', line: 'waiting for you' })
    expect(supervisorStatus(view({ ownerAsks: 2 })).line).toBe('waiting for you · 2 questions')
  })
  it('failure and limit win over the rest', () => {
    expect(supervisorStatus(view({ alive: false, ownerAsks: 1 })).state).toBe('failed')
    expect(supervisorStatus(view({ failed: 'could not start' })).line).toBe('failed · could not start')
    expect(supervisorStatus(view({ limitUntil: '18:00', failed: 'x' }))).toMatchObject({ state: 'limit', line: 'limit reached · back at 18:00' })
  })
  it('lists live children only', () => {
    expect(liveChildren(view({ children: [kid('a', 'done'), kid('b', 'idle')] })).map((c) => c.id)).toEqual(['b'])
  })
})
