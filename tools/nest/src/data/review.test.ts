import { describe, expect, it } from 'vitest'
import { ApiError } from './api'
import { fixtureSource } from './fixtures'
import { EMPTY_REVIEW, verdictOf, diffLines, excerpt, modeOf, postText, severityRows, stageOf, type Finding, type Review } from './review'

const ref = { repo: 'team/api', number: 242 }
const f = (over: Partial<Finding>): Finding => ({ id: 'f1', title: 't', severity: 'nit', body: 'b', state: 'pending', ...over })
const done = (findings: Finding[], mode: 'peer' | 'self' = 'peer'): Review => ({ ...EMPTY_REVIEW, findings, review: { state: 'done', mode } })

describe('review helpers (item_301)', () => {
  it('ends a peer review once every comment is out: approve or wait, with the blocking ones named', () => {
    const posted = { at: '2026-12-01T10:00:00Z', text: 'x' }
    const ok = done([f({ state: 'accepted', comment: 'c', posted }), f({ id: 'f2', state: 'refused' })])
    expect(verdictOf(ok).say).toBe('approve')
    expect(stageOf(ok)).toMatchObject({ step: 'send', move: 'Approve or wait on the author' })
    const block = done([f({ severity: 'blocking', state: 'accepted', comment: 'c', posted })])
    expect(verdictOf(block)).toMatchObject({ say: 'changes', blocking: ['F1'] })
    expect(stageOf(block).say).toBe('Changes needed: F1 is blocking.')
    const fin = { ...ok, review: { ...ok.review!, finished: { as: 'waiting' as const, at: '2026-12-01T11:00:00Z' } } }
    expect(stageOf(fin).move).toBe('Waiting on the author')
    expect(stageOf(done([f({ state: 'accepted', comment: 'c' })])).move).toBe('Check the batch, then send')
  })

  it('takes a table a review-threads session recorded: fixes applied in its commit, then push (item_471)', () => {
    const fixed = f({ state: 'accepted', fix: 'x', apply: { status: 'fixed', detail: 'in abc12345' } })
    const session: Review = { ...done([fixed], 'self'), review: { id: 'session-abc12345', state: 'done', mode: 'threads' },
      apply: { id: 'session-abc12345', state: 'done', commit: 'abc12345' } }
    expect(stageOf(session)).toMatchObject({ step: 'send', move: 'Review the commit, then push' })
    const reply = { ...session, findings: [fixed, f({ id: 'f2' })] }
    expect(stageOf(reply)).toMatchObject({ step: 'findings', move: 'Decide F2' })
    const refused = { ...EMPTY_REVIEW, review: { id: '', state: 'failed' as const, reason: 'Not started: launch refused: main already runs 2 live children (max 2). Start again on another account, or once a live run ends.' } }
    expect(stageOf(refused)).toMatchObject({ step: 'summary', move: 'Start the review again' })
    expect(stageOf(refused).say).toContain('another account')
  })

  it('picks peer on others, threads on your MR with open threads, self otherwise', () => {
    expect(modeOf({ role: 'REVIEWER', threads_open: 3 })).toBe('peer')
    expect(modeOf({ role: 'AUTHOR', threads_open: 2 })).toBe('threads')
    expect(modeOf({ role: 'AUTHOR', threads_open: 0 })).toBe('self')
  })

  it('names the next move from the run and the decisions', () => {
    expect(stageOf(EMPTY_REVIEW).move).toBe('Start the review')
    expect(stageOf({ ...EMPTY_REVIEW, review: { state: 'running' } }).say).toContain('20 s')
    expect(stageOf({ ...EMPTY_REVIEW, review: { state: 'failed', reason: 'no diff' } }).say).toBe('no diff')
    const open = done([f({ id: 'f4' }), f({ id: 'f5' }), f({ id: 'f6' })])
    expect(stageOf(open)).toMatchObject({ step: 'findings', move: 'Decide F4, then F5 to F6' })
    expect(stageOf(done([f({ id: 'f1', state: 'accepted' })])).step).toBe('send')
    const self = done([f({ state: 'accepted', fix: 'x' })], 'self')
    expect(stageOf(self).step).toBe('apply')
    expect(stageOf({ ...self, findings: [{ ...self.findings[0], apply: { status: 'fixed' } }] }).step).toBe('send')
    expect(stageOf({ ...self, findings: [{ ...self.findings[0], apply: { status: 'failed' } }] })).toMatchObject({ step: 'apply', move: 'Apply again' })
  })

  it('numbers the new side of a diff and finds the lines around a finding', () => {
    const diff = '@@ -10,3 +10,4 @@\n a\n-b\n+c\n+d\n e'
    expect(diffLines(diff).map((l) => [l.kind, l.n])).toEqual([[' ', 10], ['-', 0], ['+', 11], ['+', 12], [' ', 13]])
    const r = { ...EMPTY_REVIEW, files: [{ path: 'x.py', add: 2, del: 1, diff }] }
    const ex = excerpt(r, f({ path: 'x.py', line: 12 }), 1)!
    expect(ex.lines.map((l) => l.text)).toEqual(['c', 'd', 'e'])
    expect(ex.at).toBe(1)
    expect(excerpt(r, f({ path: 'x.py', line: 99 }))).toBeNull()
    expect(excerpt(r, f({ path: 'y.py', line: 1 }))).toBeNull()
  })

  it('posts the owner edit over crow comment and orders severities', () => {
    expect(postText(f({ comment: 'crow', note: 'mine', state: 'edited' }))).toBe('mine')
    expect(postText(f({ comment: 'crow', note: 'q', state: 'chat' }))).toBe('crow')
    const rows = severityRows([f({ id: 'f1', severity: 'nit' }), f({ id: 'f2', severity: 'blocking' }), f({ id: 'f3', severity: 'nit' })])
    expect(rows).toEqual([{ sev: 'blocking', ids: ['F2'] }, { sev: 'nit', ids: ['F1', 'F3'] }])
  })
})

describe('fixture review actions (item_301)', () => {
  it('needs a note to edit or ask, saves each decision at once', async () => {
    const a = fixtureSource().actions
    await expect(a.reviewDecide(ref, 'f4', 'edit')).rejects.toBeInstanceOf(ApiError)
    await a.reviewDecide(ref, 'f4', 'edit', 'Fold the copy into one helper.')
    const r = await a.review(ref)
    expect(r.findings.find((x) => x.id === 'f4')).toMatchObject({ state: 'edited', note: 'Fold the copy into one helper.' })
  })

  it('lists one action per accepted comment and posts one at a time behind its hash', async () => {
    const a = fixtureSource().actions
    const list = await a.reviewActions(ref)
    expect(list.map((x) => x.id)).toEqual(['post-f1', 'post-f2'])
    await expect(a.reviewAct(ref, 'post-f1', 'stale')).rejects.toMatchObject({ status: 409 })
    await a.reviewAct(ref, 'post-f1', list[0].hash)
    expect((await a.reviewActions(ref)).map((x) => x.id)).toEqual(['post-f2'])
    expect((await a.review(ref)).findings[0].posted?.text).toBe(list[0].text)
  })
})
