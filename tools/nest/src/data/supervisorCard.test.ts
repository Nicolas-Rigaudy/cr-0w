import { describe, expect, it } from 'vitest'
import type { Child } from '../motion/childLinks'
import type { InboxItem } from './types'
import type { WorkItem } from './work'
import { liveChildren, supervisorStatus, supervisorViewOf, type SupChild, type SupervisorFeed, type SupervisorView } from './supervisorCard'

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
    expect(supervisorStatus(view({ limit: { until: '18:00' }, failed: 'x' }))).toMatchObject({ state: 'limit', line: 'limit reached · back at 18:00' })
    expect(supervisorStatus(view({ limit: {} })).line).toBe('limit reached')
  })
  it('lists live children only', () => {
    expect(liveChildren(view({ children: [kid('a', 'done'), kid('b', 'idle')] })).map((c) => c.id)).toEqual(['b'])
  })
})

const unit = (o: Partial<WorkItem>): WorkItem => ({ id: 'x', kind: 'run', project: 'cr-0w', title: 't', state: 'working', source: { section: 'dispatch', ref: 'r' }, ...o })
const row = (id: string, state: InboxItem['state']) => ({ id, state }) as InboxItem

describe('supervisorViewOf', () => {
  it('names children by their Desk unit and reads supervising 2 with no open ask', () => {
    const children: Child[] = [
      { id: 'run-1', kind: 'run', state: 'running' },
      { id: 'ch-2', kind: 'session', launch_pid: 42, state: 'running' },
      { id: 'run-3', kind: 'run', state: 'finished' },
      { id: 'run-4', kind: 'run', live: false, state: 'running' },
    ]
    const work = [unit({ title: 'Desk strip', source: { section: 'dispatch', ref: 'run-1' } }),
      unit({ kind: 'session', title: 'Lambda threads', project: 'lambda', state: 'needs', source: { section: 'sessions', ref: '42' } })]
    const v = supervisorViewOf({ present: true, children, work, announced: [{ id: 'a1', question: 'q' }], inbox: [row('ask/a1', 'answered')] })
    expect(v.children.map((c) => [c.title, c.project, c.state, c.kind])).toEqual([
      ['Desk strip', 'cr-0w', 'working', 'run'], ['Lambda threads', 'lambda', 'needs', 'session'], ['run-3', '', 'done', 'run']])
    expect(supervisorStatus(v)).toMatchObject({ state: 'supervising', line: 'supervising 2' })
  })
  it('counts only announced asks still open in the Inbox', () => {
    const v = supervisorViewOf({ present: true, children: [], work: null, inbox: [row('ask/a1', 'open'), row('ask/zz', 'open')],
      announced: [{ id: 'a1', question: 'q' }, { id: 'a1', question: 'q' }, { id: 'a2', question: 'q' }] })
    expect(v.ownerAsks).toBe(1)
  })
  it('a thread error reads failed', () => {
    expect(supervisorStatus(supervisorViewOf({ present: true, error: 'unreachable', children: [], work: null, announced: [], inbox: [] })).line).toBe('failed · unreachable')
  })

  const feed = (o: Partial<SupervisorFeed>): SupervisorFeed => ({ state: 'idle', children: 0, asks: 0, fixes: [], ...o })
  const base = { present: true, children: [], work: null, announced: [], inbox: [] }
  it('shows the fix log from the feed, newest first, in Paris time', () => {
    const v = supervisorViewOf({ ...base, feed: feed({ fixes: [
      { at: '2026-12-16T09:40:00Z', child: 'run-1', project: 'cr-0w', cause: 'stalled', action: 'nudged the run' },
      { at: '2026-12-16T09:05:00Z', action: 'restarted the feed' },
    ] }) })
    expect(v.fixes).toEqual([
      { at: '10:40', text: 'nudged the run (stalled)', child: 'run-1' },
      { at: '10:05', text: 'restarted the feed', child: undefined },
    ])
    expect(supervisorViewOf(base).fixes).toEqual([])
  })
  it('reads limit reached from the feed, with the reset time when known', () => {
    const v = supervisorViewOf({ ...base, feed: feed({ state: 'limit', limit: { account: 'a1', at: '2026-12-16T12:00:00Z', until: '2026-12-16T17:00:00Z' } }) })
    expect(supervisorStatus(v)).toMatchObject({ state: 'limit', mood: 'fail', line: 'limit reached · back at 18:00' })
    expect(supervisorStatus(supervisorViewOf({ ...base, feed: feed({ limit: { at: '2026-12-16T12:00:00Z' } }) })).line).toBe('limit reached')
  })
  it('a feed failure reads failed', () => {
    expect(supervisorStatus(supervisorViewOf({ ...base, feed: feed({ state: 'failed', failed: 'claude missing' }) })).line).toBe('failed · claude missing')
  })
})
