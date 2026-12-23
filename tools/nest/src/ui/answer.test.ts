import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../data/api'
import type { Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import type { InboxItem } from '../data/types'
import { actionStore } from '../data/useAction'
import { DataContext } from '../data/useData'
import { answerable, answerId, current, draftKey, pickLead, shownNext, useAnswer } from './answer'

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

describe('an AFK decision whose place in the list is taken by another one (item_549)', () => {
  const at = (n: number, ask: string): InboxItem => ({ ...row(`afk:2026-12-23:cr-0w:${n}`, 0), mission: '', kind: 'afk', source: 'afk', ask })

  it('refuses the click made on the old question, records nothing and reads the question again', async () => {
    // A fake core that checks the text like core does, and records by place without it.
    let list = ['Old?']
    const recorded: string[] = []
    const src = fixtureSource()
    const actions = { ...src.actions, decisionAnswer: async (id: string, _option: string, _note: string, question?: string) => {
      const now = list[Number(id.slice(id.lastIndexOf(':') + 1)) - 1]
      if (question !== undefined && question !== now) throw new ApiError(409, 'Nothing was recorded.')
      recorded.push(now)
    } }
    const store = actionStore<Snapshot>(() => {})
    let stale = 0
    let a: ReturnType<typeof useAnswer> | undefined
    const open = (r: InboxItem) => {
      const Probe = () => { a = useAnswer(r, [r], [], async () => {}, { ...store, view: {} as Snapshot }, r.ask, () => { stale++ }); return null }
      renderToStaticMarkup(createElement(DataContext.Provider, { value: { ...src, actions } }, createElement(Probe)))
    }
    open(at(1, 'Old?'))
    list = ['New?', 'Old?']
    expect(await a!.send('pick', '1')).toBe(false)
    expect(recorded).toEqual([])
    expect(stale).toBe(1)
    expect(store.error(answerId('afk:2026-12-23:cr-0w:1'))).toBe('Nothing was recorded.')
    open(at(2, 'Old?'))
    expect(await a!.send('pick', '1')).toBe(true)
    expect(recorded).toEqual(['Old?'])
  })

  it('says so when the open row takes another question, not when the owner opens another row', () => {
    const old = shownNext({ swapped: false }, at(1, 'Old?'))
    expect(old.swapped).toBe(false)
    expect(shownNext(old, at(1, 'Old?'))).toBe(old)
    const next = shownNext(old, at(1, 'New?'))
    expect(next.swapped).toBe(true)
    expect(shownNext(next, at(1, 'New?'))).toBe(next)
    expect(shownNext(next, at(2, 'Old?')).swapped).toBe(false)
    expect(shownNext(shownNext(old, row('m1/v1', 1)), undefined).swapped).toBe(false)
  })

  it('keeps the typed note with its question', () => {
    expect(draftKey(at(2, 'Old?'))).toBe(draftKey(at(1, 'Old?')))
    expect(draftKey(at(1, 'New?'))).not.toBe(draftKey(at(1, 'Old?')))
    expect(draftKey(row('m1/v1', 1))).toBe('answer.m1/v1')
  })
})
