import { describe, expect, it } from 'vitest'
import type { Agent, FinishedRun } from './live'
import type { Mission } from './types'
import type { OpsQueued } from './ops'
import { workWhen, type WorkItem } from './work'
import { agentOf, deskTag, failedStart, flatOf, itemRef, liveSessionOf, missionMrLinks, mrSummaryOf, paneGroups, panesOf, summaryOf, unitOfAgent } from './deskPanes'

const w = (id: string, state: WorkItem['state'], extra: Partial<WorkItem> = {}): WorkItem => {
  const [kind, ref] = id.split(':') as [WorkItem['kind'], string]
  return { id, kind, project: 'p', title: id, state, source: { section: 'dispatch', ref }, ...extra }
}
const agent = (pid: number, kind: Agent['kind'], state: string, extra: Partial<Agent> = {}): Agent =>
  ({ kind, pid, account: 'main', project: 'p', cwd: '/', state, ...extra })
const mission = (id: string, state: Mission['state']) => ({ id, project: 'p', goal: `goal ${id}`, state, updated: '2026-11-09T10:00:00Z' }) as Mission
const fin = (run_id: string, status: string): FinishedRun => ({ run_id, project: 'p', label: run_id, status })

describe('desk panes (item_295)', () => {
  it('lists Done newest end first across missions, sessions and finished runs (item_459 AC1)', () => {
    const p = panesOf([w('mission:old', 'done', { since: '2026-12-15T16:00:00Z' }), w('session:s', 'done', { since: '2026-12-15T22:00:00Z' }),
      w('mission:none', 'done')], [], [],
    [{ ...fin('r1', 'done'), ended_at: '2026-12-15T23:50:00Z' }, { ...fin('r2', 'done'), ended_at: '2026-12-15T20:00:00+01:00' }])
    expect(p.done.map((x) => x.id)).toEqual(['run:r1', 'session:s', 'run:r2', 'mission:old', 'mission:none'])
  })

  it('sorts the feed into the six panes, failures with what needs you', () => {
    const p = panesOf([w('session:1', 'needs'), w('run:a', 'failed'), w('run:b', 'working'), w('parked:c', 'sleeping'), w('session:2', 'idle'), w('mission:q', 'queued'), w('mission:m', 'done')], [], [])
    expect(p.needs.map((x) => x.id)).toEqual(['session:1', 'run:a'])
    expect(p.blocked.map((x) => x.id)).toEqual(['parked:c'])
    expect(p.moving.map((x) => x.id)).toEqual(['run:b'])
    expect(p.idle.map((x) => x.id)).toEqual(['session:2'])
    expect(p.queued.map((x) => x.id)).toEqual(['mission:q'])
    expect(p.done.map((x) => x.id)).toEqual(['mission:m'])
  })

  it('leaves MRs that wait on others off the desk; an MR that needs you or runs stays', () => {
    const p = panesOf([w('mr:a', 'queued', { why: 'waiting on author' }), w('mr:b', 'queued', { why: 'approved' }), w('mr:c', 'needs'), w('mr:d', 'working')], [], [])
    expect(p.queued).toEqual([])
    expect(p.needs.map((x) => x.id)).toEqual(['mr:c'])
    expect(p.moving.map((x) => x.id)).toEqual(['mr:d'])
  })

  it('adds queued missions and finished runs the feed does not list', () => {
    const p = panesOf([w('mission:m1', 'working')], [], [mission('m1', 'queued'), mission('m2', 'preflight')], [fin('r1', 'failed'), fin('r2', 'done')])
    expect(p.queued.map((x) => x.id)).toEqual(['mission:m2'])
    expect(p.queued[0].why).toBe('preflight')
    expect(p.done.map((x) => [x.id, x.state])).toEqual([['run:r1', 'failed'], ['run:r2', 'done']])
  })

  it('falls back to the live agents without the feed', () => {
    const p = panesOf(null, [agent(1, 'session', 'waiting'), agent(2, 'session', 'setup'), agent(3, 'run', 'working', { run_id: 'r3' }),
      agent(4, 'session', 'waiting', { state_reason: 'idle_prompt' })], [])
    expect(p.needs.map((x) => x.id)).toEqual(['session:1', 'session:2'])
    expect(p.needs[1].why).toBe('waits on setup')
    expect(p.moving.map((x) => x.id)).toEqual(['run:r3'])
    expect(p.idle.map((x) => x.id)).toEqual(['session:4'])
    expect(p.done).toEqual([])
  })

  it('puts a start that failed for good in Needs you with its cause (item_555)', () => {
    const p = panesOf([], [], [], [], [
      { kind: 'launch', id: 'q1', project: 'p', title: 'wire it', launch_kind: 'run', failed: true, reason: 'the item has work on a branch' },
      { kind: 'launch', id: 'q2', project: 'p', title: 'next one', launch_kind: 'run', reason: 'waits for wire it to finish: it works in the same folder' },
    ])
    expect(p.needs.map((x) => [x.id, x.state, x.why, failedStart(x)])).toEqual([['launch:q1', 'failed', 'the item has work on a branch', true]])
    expect(p.blocked.map((x) => [x.id, x.why, failedStart(x)])).toEqual([['launch:q2', 'waits for wire it to finish: it works in the same folder', false]])
  })

  it('blocks a held mission with the reason of the tick and the start of the forecast, never an invented one (item_439)', () => {
    const held = (id: string, why: string) => ({ ...mission(id, 'queued'), held: why })
    const forecast: OpsQueued[] = [
      { kind: 'mission', id: 'h1', project: 'p', title: 'goal h1', account: 'work', expected_start: '2026-11-09T16:30:00Z', reason: '17:30 reset' },
      { kind: 'mission', id: 'h2', project: 'p', title: 'goal h2', reason: 'held: no account free' },
      { kind: 'launch', id: 'l1', project: 'p', title: 'run launch', launch_kind: 'run', account: 'main', reason: 'after the child in its checkout ends' },
      { kind: 'launch', id: 'l2', project: 'p', title: 'Wire it', expected_start: '2026-11-09T18:00:00Z', reason: '19:00 reset' },
      { kind: 'routine', id: 'r', project: 'p', title: 'routine' },
    ]
    const p = panesOf([w('mission:q', 'queued')], [], [held('h1', 'usage limit on work'), held('h2', 'no account free'), mission('q2', 'queued')], [], forecast)
    expect(p.blocked.map((x) => [x.id, x.why, x.starts_at])).toEqual([
      ['mission:h1', 'held: usage limit on work', '2026-11-09T16:30:00Z'],
      ['mission:h2', 'held: no account free', null],
      ['launch:l1', 'after the child in its checkout ends', null],
      ['launch:l2', 'usage limit', '2026-11-09T18:00:00Z'],
    ])
    expect(p.blocked.map((x) => x.kind)).toEqual(['mission', 'mission', 'run', 'session'])
    expect(p.queued.map((x) => x.id)).toEqual(['mission:q', 'mission:q2'])
    expect(summaryOf(p).blocked).toBe(4)
    expect(deskTag(p.blocked[0])).toEqual({ tag: 'HOLD', tone: 'q' })
    expect(deskTag(p.queued[0])).toEqual({ tag: 'NEXT', tone: 'q' })
    expect(workWhen(p.blocked[1], new Date('2026-11-09T15:00:00Z'))).toBe('')
  })

  it('blocks a live agent stopped by a usage limit with its reset, never moving (item_439)', () => {
    const p = panesOf(null, [agent(1, 'run', 'limit', { run_id: 'r1', reset_at: 1794243600 }), agent(2, 'session', 'limit'), agent(3, 'run', 'working', { run_id: 'r3' })], [])
    expect(p.blocked.map((x) => [x.id, x.state, x.resets_at])).toEqual([['run:r1', 'sleeping', '2026-11-09T17:00:00.000Z'], ['session:2', 'sleeping', undefined]])
    expect(p.moving.map((x) => x.id)).toEqual(['run:r3'])
  })

  it('keeps every project in the panes', () => {
    const p = panesOf([w('run:a', 'working'), w('run:b', 'working', { project: 'q' })], [], [])
    expect(p.moving.map((x) => x.id)).toEqual(['run:a', 'run:b'])
  })

  it('nests mission units under their goal and skips a folded queue', () => {
    const items = [w('mission:m', 'working'), w('run:a', 'working', { mission: 'm' }), w('run:b', 'working')]
    expect(paneGroups(items).map((g) => [g.item.id, g.children.map((c) => c.id)])).toEqual([['mission:m', ['run:a']], ['run:b', []]])
    const p = panesOf([...items, w('mission:q', 'queued')], [], [])
    expect(flatOf(p, true).map((x) => x.id)).toEqual(['mission:m', 'run:a', 'run:b'])
    expect(flatOf(p, false).map((x) => x.id)).toContain('mission:q')
  })

  it('links units and live agents both ways', () => {
    const run = agent(7, 'run', 'working', { run_id: 'a1' })
    const ses = agent(8, 'session', 'waiting')
    const p = panesOf([w('run:a1', 'working'), w('session:8', 'needs')], [run, ses], [])
    expect(agentOf(p.moving[0], [run, ses])).toBe(run)
    expect(unitOfAgent(p, ses)?.id).toBe('session:8')
    expect(itemRef('Implement item_295 end to end')).toBe('item_295')
    expect(itemRef('no ref')).toBeUndefined()
  })
})

describe('desk row tags (item_304)', () => {
  it('names each row by what it waits on, toned by state', () => {
    const t = (id: string, state: WorkItem['state'], why?: string) => deskTag(w(id, state, { why }))
    expect(t('run:a', 'failed')).toEqual({ tag: 'FAIL', tone: 'f' })
    expect(t('mr:1', 'failed')).toEqual({ tag: 'PIPE', tone: 'f' })
    expect(t('session:1', 'needs', 'asks AskUserQuestion')).toEqual({ tag: 'ASK', tone: 'n' })
    expect(t('session:1', 'needs', 'asks Bash')).toEqual({ tag: 'BASH', tone: 'n' })
    expect(t('mission:m', 'needs', 'choice')).toEqual({ tag: 'PICK', tone: 'n' })
    expect(t('mr:1', 'needs', '2 threads open')).toEqual({ tag: 'THRD', tone: 't' })
    expect(t('mr:1', 'needs', 'review asked')).toEqual({ tag: 'REVW', tone: 't' })
    expect(t('session:1', 'working').tag).toBe('LIVE')
    expect(t('run:a', 'working').tag).toBe('RUN')
    expect(t('parked:c', 'sleeping')).toEqual({ tag: 'HOLD', tone: 'q' })
    expect(t('session:2', 'idle')).toEqual({ tag: 'IDLE', tone: 'i' })
    expect(t('mission:m', 'done')).toEqual({ tag: 'DONE', tone: 'd' })
    expect(deskTag(w('run:x', 'done', { why: 'run failed, dismissed' }))).toEqual({ tag: 'DISM', tone: 'f' })
    expect(deskTag(w('run:y', 'done', { why: 'run failed, superseded by abc' }))).toEqual({ tag: 'DONE', tone: 'd' })
  })
})

describe('needs you MR line (item_312)', () => {
  const mr = (ref: string, state: WorkItem['state'], why: string) => w(`mr:${ref}`, state, { title: `${ref} Some title`, why, source: { section: 'mrs', ref: `https://forge/${ref}` } })
  const items = [w('session:1', 'needs'), mr('!245', 'needs', 'review asked'), mr('!251', 'needs', '2 threads open'), mr('!253', 'needs', 'review asked'), mr('#9', 'failed', 'pipeline failed: test')]

  it('sums the MRs by what they wait on, each ref linking to its tab', () => {
    expect(mrSummaryOf(items)).toEqual({
      n: 3,
      groups: [
        { say: 'review', links: [{ ref: '!245', href: '/mrs?mr=245&tab=review' }, { ref: '!253', href: '/mrs?mr=253&tab=review' }] },
        { say: 'threads', links: [{ ref: '!251', href: '/mrs?mr=251&tab=threads' }] },
      ],
    })
    expect(mrSummaryOf([w('session:1', 'needs')])).toBeNull()
  })

  it('keeps the needs count but leaves waiting MRs out of the rows and j / k', () => {
    const p = panesOf(items, [], [])
    expect(summaryOf(p).needs).toBe(5)
    expect(flatOf(p, false).map((x) => x.id)).toEqual(['session:1', 'mr:#9'])
  })

  it('shows a red pipeline as its own failed row, never in the need-you line, even with open threads (item_382)', () => {
    const red = mr('!263', 'failed', 'pipeline failed: test')
    const p = panesOf([red, mr('!251', 'needs', '3 threads open')], [], [])
    expect(flatOf(p, false).map((x) => x.id)).toEqual(['mr:!263'])
    expect(deskTag(red)).toEqual({ tag: 'PIPE', tone: 'f' })
    expect(mrSummaryOf(p.needs)?.groups.flatMap((g) => g.links.map((l) => l.ref))).toEqual(['!251'])
  })
})

describe('linked missions (item_472)', () => {
  it('tags a mission by the reason it needs the owner', () => {
    const t = (why: string) => deskTag(w('mission:m', 'needs', { why }))
    expect(t('choice')).toEqual({ tag: 'PICK', tone: 'n' })
    expect(t('approval')).toEqual({ tag: 'APPR', tone: 'n' })
    expect(t('review')).toEqual({ tag: 'REVW', tone: 'n' })
    expect(t('needs-input')).toEqual({ tag: 'ASK', tone: 'n' })
    expect(t('waiting')).toEqual({ tag: 'ASK', tone: 'n' })
    expect(t('session: asks Bash')).toEqual({ tag: 'BASH', tone: 'n' })
    expect(t('session: waiting on you')).toEqual({ tag: 'ASK', tone: 'n' })
    expect(t('run: question: which env?')).toEqual({ tag: 'ASK', tone: 'n' })
    expect(t('mr: 2 threads open')).toEqual({ tag: 'THRD', tone: 't' })
    expect(t('mr: review asked')).toEqual({ tag: 'REVW', tone: 't' })
    expect(t('session: asks you in the Inbox: which env?')).toEqual({ tag: 'ASK', tone: 'n' })
    expect(deskTag(w('session:1', 'needs', { why: 'asks you in the Inbox: which env?' }))).toEqual({ tag: 'ASK', tone: 'n' })
  })

  it('keeps a red pipeline MR its own failed row in Needs you', () => {
    const work = [
      w('mission:m', 'working', { mission: 'm', why: 'session', source: { section: 'missions', ref: 'm' } }),
      w('session:7', 'working', { mission: 'm' }),
      w('mr:275', 'failed', { mission: 'm', title: '!275 fix', why: 'pipeline failed: test', source: { section: 'mrs', ref: '275' } }),
    ]
    const p = panesOf(work, [], [])
    expect(p.needs.map((x) => x.id)).toEqual(['mr:275'])
    expect(p.moving.map((x) => x.id).sort()).toEqual(['mission:m', 'session:7'])
    const together = [work[0], work[2]].map((x) => ({ ...x, state: 'failed' as const }))
    expect(paneGroups(together).map((g) => [g.item.id, g.children.map((c) => c.id)])).toEqual([['mission:m', []], ['mr:275', []]])
  })

  it('links each MR of a mission to the tab that acts on it', () => {
    const work = [
      w('mr:275', 'needs', { mission: 'm', title: '!275 fix', why: '2 threads open' }),
      w('mr:276', 'needs', { mission: 'm', title: '!276 more', why: 'review asked' }),
      w('mr:277', 'queued', { mission: 'm', title: '!277 wait', why: 'waiting on review' }),
      w('mr:9', 'needs', { title: '!9 other', why: '1 thread open' }),
    ]
    expect(missionMrLinks('m', work).map((l) => l.href)).toEqual(['/mrs?mr=275&tab=threads', '/mrs?mr=276&tab=review', '/mrs?mr=277&tab=overview'])
  })

  it('shows a mission, its session and its MR as one row', () => {
    const work = [
      w('mission:m', 'working', { mission: 'm', why: 'session', source: { section: 'missions', ref: 'm' } }),
      w('session:7', 'working', { mission: 'm' }),
      w('mr:275', 'needs', { mission: 'm', title: '!275 fix', why: '2 threads open', source: { section: 'mrs', ref: '275' } }),
      w('mr:9', 'needs', { title: '!9 other', why: 'review asked', source: { section: 'mrs', ref: '9' } }),
    ]
    const p = panesOf(work, [], [])
    expect(p.moving.map((x) => x.id).sort()).toEqual(['mission:m', 'mr:275', 'session:7'])
    expect(p.needs.map((x) => x.id)).toEqual(['mr:9'])
    expect(paneGroups(p.moving).map((g) => [g.item.id, g.children.map((c) => c.id)])).toEqual([['mission:m', ['mr:275', 'session:7']]])
    expect(mrSummaryOf(p.needs)?.groups.flatMap((g) => g.links.map((l) => l.ref))).toEqual(['!9'])
  })

  it('keeps a mission MR out of the needs summary when the mission needs you too', () => {
    const items = [
      w('mission:m', 'needs', { why: 'choice', source: { section: 'missions', ref: 'm' } }),
      w('mr:275', 'needs', { mission: 'm', title: '!275 fix', why: '2 threads open' }),
    ]
    expect(mrSummaryOf(items)).toBeNull()
    expect(paneGroups(items).map((g) => [g.item.id, g.children.map((c) => c.id)])).toEqual([['mission:m', ['mr:275']]])
  })

  it('finds the live session a mission box tells', () => {
    const work = [
      w('session:7', 'idle', { mission: 'm' }),
      w('session:8', 'needs', { mission: 'm' }),
      w('session:9', 'working', { mission: 'other' }),
    ]
    const agents = [agent(7, 'session', 'idle'), agent(8, 'session', 'waiting'), agent(9, 'session', 'working')]
    expect(liveSessionOf('m', work, agents)?.pid).toBe(8)
    expect(liveSessionOf('m', work, agents.filter((a) => a.pid !== 8))?.pid).toBe(7)
    expect(liveSessionOf('m', work, [])).toBeUndefined()
    expect(liveSessionOf('x', work, agents)).toBeUndefined()
  })
})
