import { describe, expect, it } from 'vitest'
import { feed, type Snapshot } from './feed'
import { fixtureSource } from './fixtures'
import { answerOf, docsOf, followupTag, followupWhen, inboxBadge, inboxTag, readingText, toAnswer, waitingOn, type AnswerRow } from './inbox'
import { openInbox } from './state'
import type { Mail } from './live'
import { scopeSnapshot } from './scope'
import type { InboxItem } from './types'
import { workOf, type WorkItem } from './work'

const snapshot = async (): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(fixtureSource(), (x) => { box.s = x })()
  return box.s!
}

const ask = (id: string, created: string, extra: Partial<InboxItem> = {}) =>
  ({ id, mission: 'm', project: 'p', type: 'decision', state: 'open', created, ask: id, verbs: [], artifacts: [], version: 1, source: 'crow', file: 'f', ...extra }) as unknown as InboxItem
const work = (id: string, state: WorkItem['state'], since?: string, extra: Partial<WorkItem> = {}) =>
  ({ id, kind: 'run', project: 'p', title: id, state, since, source: { section: 'dispatch', ref: id }, ...extra }) as WorkItem
const mail = (id: string): Mail => ({ id, subject: id })

describe('toAnswer', () => {
  // item_457: an fyi report and a run signal, open or closed, never wait on the owner.
  it('holds only rows that wait on an answer', () => {
    const rows = toAnswer([
      ask('q', '2026-12-15T10:00:00Z'),
      ask('f', '2026-12-15T10:00:00Z', { type: 'fyi' }),
      ask('signal:run1:1', '2026-12-15T10:00:00Z', { type: 'needs-input', source: 'signal', state: 'answered' } as Partial<InboxItem>),
      ask('signal:run2:1', '2026-12-15T10:00:00Z', { type: 'needs-input', source: 'signal' } as Partial<InboxItem>),
    ], null, [])
    expect(rows.map((r) => r.key)).toEqual(['q:q'])
  })
  it('lists questions and mail by wait, never failed work (owner 2026-11-16)', () => {
    const rows = toAnswer(
      [ask('q-new', '2026-11-09T15:00:00+01:00'), ask('q-old', '2026-11-09T10:00:00+01:00'), ask('f', '2026-11-09T09:00:00+01:00', { type: 'fyi' })],
      [work('w-late', 'failed', '2026-11-09T15:30:00+01:00'), work('w-needs', 'needs', '2026-11-09T08:00:00+01:00'), work('w-early', 'failed', '2026-11-09T11:00:00+01:00')],
      [mail('m-1'), mail('m-2')],
    )
    expect(rows.map((r) => r.key)).toEqual(['w:w-needs', 'q:q-old', 'q:q-new', 'm:m-1', 'm:m-2'])
  })

  it('skips answered questions and works without the work feed', () => {
    const rows = toAnswer([ask('done', '2026-11-09T10:00:00+01:00', { state: 'answered' } as Partial<InboxItem>)], null, [mail('m')])
    expect(rows.map((r) => r.key)).toEqual(['m:m'])
  })

  it('merges the fixture sources', async () => {
    const rows = answerOf(await snapshot())
    const kinds = rows.map((r) => r.kind)
    expect(new Set(kinds)).toEqual(new Set(['ask', 'prompt', 'mail']))
    expect(rows.filter((r) => r.kind === 'mail').map((r) => r.key)).toEqual(['m:mail-2', 'm:mail-1'])
    expect(kinds.lastIndexOf('ask')).toBeLessThan(kinds.indexOf('mail'))
  })

  it('has no failed run or MR row (owner 2026-11-16)', async () => {
    const s = await snapshot()
    expect(workOf(s.sections.work)?.some((w) => w.state === 'failed')).toBe(true)
    const rows = answerOf(s)
    expect(rows.map((r) => r.key)).not.toContain('w:run:0ff1ce01')
    expect(rows.some((r) => r.key.startsWith('w:mr:'))).toBe(false)
    expect(rows.some((r) => r.kind === 'prompt' && r.item.state === 'failed')).toBe(false)
  })
})

describe('questions (owner 2026-11-16)', () => {
  const at = '2026-11-09T10:00:00+01:00'
  it('takes a mission question, a waiting run and a waiting session', () => {
    const rows = toAnswer([ask('q', at, { mission: 'inbox-filters' })], [
      work('run:r', 'needs', at, { why: 'asks Bash' }),
      work('session:s', 'needs', at, { kind: 'session', why: 'asks AskUserQuestion' }),
    ], [])
    expect(rows.map((r) => [r.key, r.kind])).toEqual([['q:q', 'ask'], ['w:run:r', 'prompt'], ['w:session:s', 'prompt']])
  })

  it('leaves out MRs asking a review, parked sessions and working items', () => {
    const rows = toAnswer([], [
      work('mr:1', 'needs', at, { kind: 'mr', why: 'review asked' }),
      work('parked:p', 'sleeping', at, { kind: 'parked' }),
      work('session:w', 'working', at, { kind: 'session' }),
    ], [])
    expect(rows).toEqual([])
  })

  it('lists a mission question once, not again as the mission needs item', () => {
    const rows = toAnswer([ask('q', at, { mission: 'm1' })], [work('mission:m1', 'needs', at, { kind: 'mission', mission: 'm1', why: 'choice' })], [])
    expect(rows.map((r) => r.key)).toEqual(['q:q'])
  })

  it('leaves out a mission waiting on the owner without an inbox question (owner 2026-11-16)', () => {
    const rows = toAnswer([ask('q', at, { mission: 'm1' })], [
      work('mission:m1', 'needs', at, { kind: 'mission', mission: 'm1', why: 'choice' }),
      work('mission:m2', 'needs', at, { kind: 'mission', mission: 'm2', why: 'waiting for a review' }),
    ], [])
    expect(rows.map((r) => r.key)).toEqual(['q:q'])
  })

  it('orders a waiting session by wait_s', () => {
    const now = new Date('2026-11-09T12:00:00+01:00')
    const rows = toAnswer([ask('q', '2026-11-09T11:00:00+01:00')], [work('session:s', 'needs', '2026-11-09T08:00:00+01:00', { kind: 'session', wait_s: 600 })], [], now)
    expect(rows.map((r) => r.key)).toEqual(['q:q', 'w:session:s'])
  })

  it('maps the fixture sessions waiting on a prompt', async () => {
    const rows = answerOf(await snapshot())
    expect(rows.filter((r) => r.kind === 'prompt').map((r) => r.key).sort()).toEqual(['w:session:5151', 'w:session:5252', 'w:session:6161'])
    expect(rows.some((r) => r.key.startsWith('w:mr:'))).toBe(false)
    expect(rows.some((r) => r.key.startsWith('w:mission:'))).toBe(false)
  })
})

describe('scope filter on mail', () => {
  it('work keeps the mail, perso drops it', async () => {
    const s = await snapshot()
    const mails = (m: Snapshot) => answerOf(m).filter((r) => r.kind === 'mail').length
    expect(mails(scopeSnapshot(s, 'all'))).toBe(2)
    expect(mails(scopeSnapshot(s, 'work'))).toBe(2)
    expect(mails(scopeSnapshot(s, 'perso'))).toBe(0)
  })
})

describe('inboxBadge (owner 2026-11-16)', () => {
  it('equals the To answer length, mail included', async () => {
    const s = await snapshot()
    const rows = answerOf(s)
    expect(rows.some((r) => r.kind === 'mail')).toBe(true)
    expect(inboxBadge(s)).toEqual({ n: rows.length })
  })

  it('equals the To answer length in every scope', async () => {
    const s = await snapshot()
    for (const sc of ['all', 'work', 'perso'] as const) {
      const v = scopeSnapshot(s, sc)
      expect(inboxBadge(v).n).toBe(answerOf(v).length)
    }
  })

  it('equals the To answer length without the work feed', async () => {
    const s = await snapshot()
    const bare = { ...s, sections: { ...s.sections, work: undefined } } as unknown as Snapshot
    expect(inboxBadge(bare)).toEqual({ n: answerOf(bare).length })
  })
})

describe('inboxTag (item_304)', () => {
  const ask = (over: Partial<InboxItem>): AnswerRow => ({ key: 'k', kind: 'ask', at: '', item: {
    id: 'm/v1', mission: 'm', project: 'p', version: 1, file: 'f.md', ask: 'a', type: 'choice', source: 'questions',
    verbs: ['pick'], artifacts: [], state: 'open', created: '', answered: null, ...over } as InboxItem })
  it('maps each kind to a text tag and a tone', () => {
    expect(inboxTag(ask({ type: 'choice' }))).toEqual({ tag: 'PICK', tone: 'n' })
    expect(inboxTag(ask({ type: 'approval', source: 'plan' }))).toEqual({ tag: 'APPR', tone: 'n' })
    expect(inboxTag(ask({ type: 'review', source: 'report' }))).toEqual({ tag: 'DOC', tone: 't' })
    expect(inboxTag(ask({ type: 'choice', source: 'mockup', artifacts: ['a.png', 'b.png'] }))).toEqual({ tag: 'REVW', tone: 't' })
    expect(inboxTag(ask({ type: 'needs-input' }))).toEqual({ tag: 'ASK', tone: 'n' })
    expect(inboxTag(ask({ type: 'choice', source: 'afk', kind: 'afk' }))).toEqual({ tag: 'PICK', tone: 'n' })
    expect(inboxTag({ key: 'm', kind: 'mail', item: {} } as unknown as AnswerRow)).toEqual({ tag: 'MAIL', tone: 'n' })
  })
})

describe('docsOf / readingText (item_354)', () => {
  const row = (file: string, artifacts: string[]) => ({ id: 'm/v1', file, artifacts } as unknown as InboxItem)
  it('lists the row file first, then its Markdown and PDF artifacts', () => {
    expect(docsOf(row('report.v1.md', ['outbox/a.png', 'outbox/spec.pdf', 'outbox/notes.MD']))).toEqual([
      { path: undefined, name: 'report.v1.md', pdf: false },
      { path: 'outbox/spec.pdf', name: 'spec.pdf', pdf: true },
      { path: 'outbox/notes.MD', name: 'notes.MD', pdf: false },
      { path: 'outbox/a.png', name: 'a.png', pdf: false, img: true },
    ])
  })
  it('reads a lone image as a picture, leaves two or more to the boards (item_352)', () => {
    expect(docsOf(row('ask.json', ['/x/shot.png']))).toEqual([{ path: '/x/shot.png', name: 'shot.png', pdf: false, img: true }])
    expect(docsOf(row('ask.json', ['/x/a.png', '/x/b.png']))).toEqual([])
  })
  it('skips rows with no readable file', () => {
    expect(docsOf(row('ask.json', ['/x/notes.txt']))).toEqual([])
  })
  it('drops the crow block and collapses blank runs', () => {
    expect(readingText('# T\n\n\n\nbody\n```crow\n{"q":1}\n```\nend')).toBe('# T\n\nbody\nend')
  })
})

// item_238: follow-ups from crow-pending wait on someone else, most overdue first.
describe('follow-ups', () => {
  const fu = (id: string, overdue: number | null, due: string | null, extra: Partial<InboxItem> = {}) =>
    ask(id, '2026-12-01T00:00:00+01:00', {
      type: 'followup', source: 'followup', mission: '', verbs: [],
      followup: { who: 'Alex', expected: null, due, overdue_days: overdue, since: '2026-12-01', origin: 'threads:9', answer: 'edit or remove the source line' },
      ...extra,
    } as Partial<InboxItem>)
  const rows = [fu('followup:threads:a', 14, '2026-12-01'), ask('q', '2026-12-15T10:00:00Z'), fu('followup:threads:b', null, '2026-12-20'), fu('followup:threads:c', null, null)]

  it('never waits in To answer, the badge or the open asks', () => {
    expect(toAnswer(rows, null, []).map((r) => r.key)).toEqual(['q:q'])
    expect(openInbox(rows).map((r) => r.id)).toEqual(['q'])
  })
  it('keeps core order and says when each is due', () => {
    expect(waitingOn(rows).map((r) => r.id)).toEqual(['followup:threads:a', 'followup:threads:b', 'followup:threads:c'])
    expect(waitingOn(rows).map(followupWhen)).toEqual(['14 days late', 'due 2026-12-20', 'since 2026-12-01'])
    expect(followupTag(rows[0])).toEqual({ tag: 'WAIT', tone: 'n' })
    expect(followupTag(rows[2])).toEqual({ tag: 'WAIT', tone: 'q' })
  })
})
