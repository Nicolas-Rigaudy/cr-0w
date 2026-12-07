import { describe, expect, it } from 'vitest'
import type { AnswerRow } from './inbox'
import type { Agent } from './live'
import type { Card } from './portfolio'
import { byUrgency, liveFor, mrNeeds, pageOf, planetTarget, readouts, waitingFor } from './projectPage'
import type { WorkItem } from './work'

const q = (id: string, project: string): AnswerRow =>
  ({ key: `q:${id}`, kind: 'ask', at: '2026-12-07T09:00:00Z', item: { id, project, type: 'choice', ask: 'Which?' } }) as unknown as AnswerRow
const mail: AnswerRow = { key: 'm:1', kind: 'mail', item: { subject: 'x' } } as unknown as AnswerRow
const agent = (pid: number, project: string, state = 'working'): Agent =>
  ({ kind: 'session', pid, account: 'a', project, cwd: '/', state }) as Agent
const card = (name: string, extra: Partial<Card> = {}): Card => ({ name, health: { value: 'on time' }, ...extra })

describe('planetTarget', () => {
  const lam = ['acme-api', 'api']
  it('opens the one question waiting (AC2)', () => {
    expect(planetTarget('acme-api', lam, [q('ask/1', 'api'), mail], [])).toBe('/inbox?item=q%3Aask%2F1')
  })
  it('opens the project page when two wait (AC2)', () => {
    expect(planetTarget('acme-api', lam, [q('a', 'api'), q('b', 'acme-api')], [])).toBe('/projects?p=acme-api')
  })
  it('opens the one live session on the Desk when nothing waits', () => {
    expect(planetTarget('cr-0w', ['cr-0w'], [], [agent(42, 'cr-0w'), agent(7, 'other')])).toBe('/desk?pid=42')
    expect(planetTarget('cr-0w', ['cr-0w'], [], [agent(42, 'cr-0w'), agent(43, 'cr-0w', 'done')])).toBe('/desk?pid=42')
  })
  it('opens the page with two live sessions, or with nothing at all', () => {
    expect(planetTarget('cr-0w', ['cr-0w'], [], [agent(1, 'cr-0w'), agent(2, 'cr-0w')])).toBe('/projects?p=cr-0w')
    expect(planetTarget('cr-0w', ['cr-0w'], [], [])).toBe('/projects?p=cr-0w')
  })
  it('a waiting question wins over a live session', () => {
    expect(planetTarget('cr-0w', ['cr-0w'], [q('x', 'cr-0w')], [agent(1, 'cr-0w')])).toBe('/inbox?item=q%3Ax')
  })
  it('a group planet routes a member by the same rule (AC3)', () => {
    const rows = [q('a', 'acme-web')]
    expect(planetTarget('acme-web', ['acme-web'], rows, [])).toBe('/inbox?item=q%3Aa')
    expect(planetTarget('acme-mobile', ['acme-mobile'], rows, [])).toBe('/projects?p=acme-mobile')
  })
})

describe('work feed rows (AC4)', () => {
  const w = (kind: WorkItem['kind'], project: string, state: WorkItem['state'], ref: string, title = 't', why?: string): WorkItem =>
    ({ id: `${kind}:${ref}`, kind, project, state, title, why, source: { section: kind === 'mr' ? 'mrs' : 'dispatch', ref } })
  it('counts the hub session the feed files under its project', () => {
    const agents = [agent(280261, 'crow (hub)'), agent(9, 'other')]
    const work = [w('session', 'cr-0w', 'working', '280261'), w('session', 'cr-0w', 'done', '9')]
    expect(liveFor(agents, ['cr-0w'], work).map((a) => a.pid)).toEqual([280261])
    expect(liveFor(agents, ['cr-0w']).length).toBe(0)
    expect(planetTarget('cr-0w', ['cr-0w'], [], agents, work)).toBe('/desk?pid=280261')
  })
  it('matches a run by its run id', () => {
    const run = { ...agent(5, 'crow (hub)'), kind: 'run', run_id: 'abc' } as Agent
    expect(liveFor([run], ['cr-0w'], [w('run', 'cr-0w', 'working', 'abc')]).length).toBe(1)
  })
  it('lists MRs that wait on the owner with their ref', () => {
    const work = [
      w('mr', 'acme-api', 'needs', 'https://g/x/-/merge_requests/257', '!257 new: a', 'review asked'),
      w('mr', 'acme-api', 'needs', 'https://g/x/-/merge_requests/260', 'no ref'),
      w('mr', 'acme-api', 'idle', 'https://g/x/-/merge_requests/1', '!1 b'),
      w('mr', 'other', 'needs', 'https://g/y/-/merge_requests/3', '!3 c'),
    ]
    expect(mrNeeds(work, ['acme-api', 'api']).map((m) => m.ref)).toEqual(['!257', '260'])
    expect(mrNeeds(null, ['x'])).toEqual([])
  })
})

describe('pageOf', () => {
  const cards = [card('acme-web', { system: 'circle' }), card('acme-mobile', { system: 'circle' }), card('cr-0w', { system: 'cr-0w' })]
  it('finds a project, a group, or nothing', () => {
    expect(pageOf('cr-0w', cards)).toMatchObject({ kind: 'project', card: { name: 'cr-0w' } })
    const g = pageOf('circle', cards)
    expect(g.kind).toBe('group')
    expect(g.kind === 'group' && g.cards.map((c) => c.name)).toEqual(['acme-web', 'acme-mobile'])
    expect(pageOf('nope', cards)).toEqual({ kind: 'none' })
  })
})

describe('group order and readouts', () => {
  it('sorts by waiting count, then health', () => {
    const cards = [card('a', { health: { value: 'idle' } }), card('b', { health: { value: 'late' } }), card('c')]
    expect(byUrgency(cards, [q('1', 'c')]).map((c) => c.name)).toEqual(['c', 'b', 'a'])
    expect(waitingFor([q('1', 'c'), mail], ['c'])).toHaveLength(1)
  })
  it('counts road, flight, ready, MRs and commits', () => {
    const now = new Date('2026-12-07T12:00:00')
    const c = card('x', { road: { done: 2, total: 5, miles: [] }, in_flight: [{}], ready: [{ ref: 'i', title: 't' }], mrs: { open: 3, mine: 1, review: 2, failed: 0 }, work: { '2026-12-06': 4, '2026-12-01': 1 } })
    expect(readouts(c, now).map((r) => [r.label, r.value, r.sub])).toEqual([
      ['done', '2', 'of 5'], ['in flight', '1', undefined], ['ready', '1', undefined], ['MRs open', '3', '2 to review'], ['commits', '5', '30 days'],
    ])
  })
})
