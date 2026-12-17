import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { fixtureSource } from '../data/fixtures'
import type { Mr } from '../data/mrs'
import { EMPTY_REVIEW, type Review } from '../data/review'
import { reviewBtn, type M } from './Mrs'
import { ReviewTab, ReviewWork, findingOf, staticRv } from './MrsReview'

const mr = {
  project: 'api', name: 'api', scope: 'work', forge: 'gitlab', repo: 'team/api', number: 242, ref: '!242', title: 'Alert ops',
  author: 'sam', role: 'REVIEWER', draft: false, approved: false, pipeline: 'passed', updated: '', created: '', branch: 'feat/alerts',
  target: 'main', url: 'https://forge/242', threads_open: 0, threads_resolved: 0,
} as unknown as Mr
const review = async (): Promise<Review> => fixtureSource().actions.review({ repo: 'team/api', number: 242 })
const html = (n: ReactElement) => renderToStaticMarkup(n)

describe('MR Review tab (item_301)', () => {
  it('ends a peer review with the verdict, Approve and Wait on author, outside the send batch', async () => {
    const r = await review()
    const out: Review = { ...r, review: { state: 'done', mode: 'peer' },
      findings: r.findings.map((f, i) => ({ ...f, state: 'accepted' as const, severity: i ? 'nit' as const : 'blocking' as const, posted: { at: '2026-12-01T10:00:00Z', text: 't' } })) }
    const end = [{ id: 'approve', kind: 'approve' as const, title: 'Approve', text: '', warnings: ['f1 is blocking'], cmd: ['glab'], hash: 'h' },
      { id: 'wait', kind: 'wait' as const, title: 'Wait', text: '', warnings: [], cmd: [], hash: 'h' }]
    const h = html(<ReviewWork rv={staticRv(out, { step: 'send', actions: end })} mr={mr} start={() => {}} />)
    expect(h).toContain('Changes needed: F1 is blocking.')
    expect(h).toContain('>Approve</button>')
    expect(h).toContain('class="btn p">Wait on author</button>')
    expect(h).not.toContain('Everything is sent.')
    expect(html(<ReviewTab mr={mr} rv={staticRv(out, { actions: end })} start={() => {}} />)).toContain('CHANGES NEEDED')
    const fin = { ...out, review: { ...out.review!, finished: { as: 'approved' as const, at: '2026-12-01T11:00:00Z' } } }
    expect(html(<ReviewWork rv={staticRv(fin, { step: 'send', actions: [] })} mr={mr} start={() => {}} />)).toContain('Approved 2026-12-01')
  })

  it('shows the unpushed review commit with its own Push, apart from the thread batch (item_315)', async () => {
    const r = await review()
    const own: Review = { ...r, review: { state: 'done', mode: 'threads' }, apply: { state: 'done', commit: 'cccccccc11' },
      findings: r.findings.map((f, i) => ({ ...f, state: 'accepted' as const, ...(i ? {} : { fix: 'x', apply: { status: 'fixed' as const } }) })) }
    const push = { id: 'push', kind: 'push' as const, title: 'Push cccccccc to origin/feat/alerts', text: 'fix[PY]: x', warnings: ['second commit on top'], cmd: ['git', 'push'], hash: 'h' }
    const commit = { commit: 'cccccccc11', subject: 'fix[PY]: x', warnings: ['second commit on top'], pushed: null,
      files: [{ path: 'src/a.py', added: '3', removed: '1' }], patch: 'diff --git a/src/a.py b/src/a.py\n+new\n', push }
    const h = html(<ReviewTab rv={staticRv(own, { actions: [], commit })} mr={mr} start={() => {}} />)
    expect(h).toContain('cccccccc')
    expect(h).toContain('fix[PY]: x')
    expect(h).toContain('a.py')
    expect(h).toContain('second commit on top')
    expect(h).toContain('>Review my edits</button>')
    expect(h).toContain('>Push cccccccc</button>')
    expect(h).toContain('1 thread action waits for the push.')
    expect(h).not.toContain('Push and send')
    const after = html(<ReviewTab rv={staticRv({ ...own, apply: { ...own.apply!, pushed: { commit: 'cccccccc11' } } },
      { actions: [{ id: 'reply-f1', kind: 'reply', title: 'Reply', text: 'Fixed.', warnings: [], cmd: ['glab'], hash: 'h' }], commit: { ...commit, push: null, pushed: { commit: 'cccccccc11', at: '2026-12-01T15:10:00Z' } } })} mr={mr} start={() => {}} />)
    expect(after).toContain('Pushed 15:10.')
    expect(after).not.toContain('>Push cccccccc</button>')
    expect(after).toContain('Send 1 thread action')
  })

  it('pushes the fixture commit once, then has no push left', async () => {
    const src = fixtureSource()
    const ref = { repo: 'team/api', number: 999 }
    await src.actions.reviewStart({ ...ref, mode: 'self' })
    await src.actions.reviewApply(ref)
    const c = await src.actions.reviewCommit(ref)
    expect(c.push?.kind).toBe('push')
    expect(c.files.length).toBe(1)
    await src.actions.reviewAct(ref, 'push', c.push!.hash)
    expect((await src.actions.reviewCommit(ref)).push).toBeNull()
  })

  it('opens on the first open finding beside its line, with the decision row', async () => {
    const rv = staticRv(await review())
    expect(rv.step).toBe('findings')
    const h = html(<ReviewWork rv={rv} mr={mr} start={() => {}} />)
    expect(h).toContain('Decide F4, then F5 to F6')
    expect(h).toContain('domain/car/alert_ops.py')
    expect(h).toContain('class="mr-ln on"')
    expect(h).toContain('4 of 6')
    for (const b of ['Accept', 'Refuse', 'Edit', 'Ask crow']) expect(h).toContain(`>${b}</button>`)
    expect(h).toContain('pattern: same loop copied, seen 1x')
    expect(h).toContain('finding 4 of 6')
  })

  it('offers no Edit or Ask crow on a table a review-threads session recorded (item_471)', async () => {
    const r = await review()
    const session: Review = { ...r, review: { id: 'session-abc12345', state: 'done', mode: 'threads', source: 'session' } }
    const work = html(<ReviewWork rv={staticRv(session)} mr={mr} start={() => {}} />)
    for (const b of ['Accept', 'Refuse']) expect(work).toContain(`>${b}</button>`)
    for (const b of ['Edit', 'Ask crow']) expect(work).not.toContain(`>${b}</button>`)
    const tab = html(<ReviewTab rv={staticRv(session, { actions: [] })} mr={mr} start={() => {}} />)
    expect(tab).toContain('>Keep</button>')
    expect(tab).not.toContain('>Edit</button>')
    const run = { ...session, review: { ...session.review!, source: undefined } }
    expect(html(<ReviewWork rv={staticRv(run)} mr={mr} start={() => {}} />)).toContain('>Ask crow</button>')
  })

  it('lists every finding as a row with Keep, Drop and Edit, then one send bar', async () => {
    const r = await review()
    const actions = await fixtureSource().actions.reviewActions({ repo: 'team/api', number: 242 })
    const h = html(<ReviewTab rv={staticRv(r, { actions })} mr={mr} start={() => {}} />)
    expect(h.match(/class="mg-fd[ "]/g)?.length).toBe(r.findings.length)
    for (const b of ['Keep', 'Drop', 'Edit', 'Undo']) expect(h).toContain(`>${b}</button>`)
    expect(h).toContain('Solid. Approve once F1 and F6 are answered.')
    expect(h).toContain('3 left')
    expect(h).toContain('>Send 2 comments</button>')
    expect(h).not.toContain('mr-ln')
  })

  it('shows the batch with the exact text and the refused count', async () => {
    const r = await review()
    const actions = await fixtureSource().actions.reviewActions({ repo: 'team/api', number: 242 })
    const h = html(<ReviewWork rv={staticRv(r, { step: 'send', actions })} mr={mr} start={() => {}} />)
    expect(h).toContain('1 refused, folded')
    expect(h).toContain(actions[0].text.replace(/'/g, '&#x27;').slice(0, 30))
    expect(h).toContain('>Send 2</button>')
    expect(findingOf(actions[0])).toBe('f1')
  })

  it('retries a failed apply with its reason, and never leaves a dead Send', async () => {
    const r = await review()
    const failed: Review = { ...r, review: { state: 'done', mode: 'threads' }, apply: { state: 'done' },
      findings: r.findings.map((f, i) => (i ? { ...f, state: 'refused' as const } : { ...f, state: 'accepted' as const, fix: 'use poetry', apply: { status: 'failed', detail: 'write denied' } })) }
    const ap = html(<ReviewWork rv={staticRv(failed, { step: 'apply' })} mr={mr} start={() => {}} />)
    expect(ap).toContain('write denied')
    expect(ap).toContain('>Apply again 1</button>')
    const send = html(<ReviewWork rv={staticRv(failed, { step: 'send', actions: [] })} mr={mr} start={() => {}} />)
    expect(send).toContain('did not apply. Go back to Apply')
    expect(send).toContain('>Done ›</button>')
    expect(send).not.toContain('disabled=""')
  })


  it('offers a start when no run exists, and waits while one runs', () => {
    const none = html(<ReviewWork rv={staticRv(EMPTY_REVIEW)} mr={mr} start={() => {}} />)
    expect(none).toContain('Start the review')
    expect(none).toContain('>Start review</button>')
    const run = html(<ReviewWork rv={staticRv({ ...EMPTY_REVIEW, review: { state: 'running' } })} mr={mr} start={() => {}} />)
    expect(run).toContain('refreshes every 20 s')
  })

  it('turns the overview button into the way back to a running or finished review', async () => {
    const r = await review()
    const seen: string[] = []
    const m = (rv: Review) => ({ picked: mr, rv: staticRv(rv), setTab: (t: string) => seen.push(t), a: { review: () => seen.push('start'), pending: () => false } }) as unknown as M
    const [none, start] = reviewBtn(m(EMPTY_REVIEW), mr)
    expect(none).toBe('Review')
    start()
    expect(reviewBtn(m({ ...EMPTY_REVIEW, review: { state: 'running' } }), mr)[0]).toBe('Review running ›')
    const [done, open] = reviewBtn(m(r), mr)
    expect(done).toBe('Open review · 3 to decide')
    open()
    expect(seen).toEqual(['start', 'review'])
  })
})
