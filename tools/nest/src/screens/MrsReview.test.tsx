import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { fixtureSource } from '../data/fixtures'
import type { Mr } from '../data/mrs'
import { EMPTY_REVIEW, type Review } from '../data/review'
import { reviewBtn, type M } from './Mrs'
import { ReviewPhone, ReviewRail, ReviewWork, findingOf, staticRv } from './MrsReview'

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
    expect(html(<ReviewRail mr={mr} rv={staticRv(out)} back={() => {}} detail={() => {}} />)).toContain('CHANGES NEEDED')
    const fin = { ...out, review: { ...out.review!, finished: { as: 'approved' as const, at: '2026-12-01T11:00:00Z' } } }
    expect(html(<ReviewWork rv={staticRv(fin, { step: 'send', actions: [] })} mr={mr} start={() => {}} />)).toContain('Approved 2026-12-01')
  })

  it('sends the thread resolves in the same batch as the single push', async () => {
    const r = await review()
    const own: Review = { ...r, review: { state: 'done', mode: 'threads' } }
    const batch = [{ id: 'push', kind: 'push' as const, title: 'Push', text: '', warnings: [], cmd: ['git', 'push'], hash: 'h' },
      { id: 'resolve-f1', kind: 'resolve' as const, title: 'Resolve f1', text: 't', warnings: ['goes after the push of cccccccc'], cmd: ['glab'], hash: 'h' }]
    const h = html(<ReviewWork rv={staticRv(own, { step: 'send', actions: batch })} mr={mr} start={() => {}} />)
    expect(h).toContain('One push, then 1 thread action in the same send: one pipeline.')
    expect(h).toContain('goes after the push of cccccccc')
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

  it('draws the rail: plate, where it is, the verdict by severity with F links', async () => {
    const rv = staticRv(await review())
    const h = html(<ReviewRail mr={mr} rv={rv} back={() => {}} detail={() => {}} />)
    for (const c of ['R-01', 'R-02', 'R-03', '‹ MRs', 'Details ›', 'PIPELINE', 'APPROVAL', 'Findings', '3 of 6']) expect(h).toContain(c)
    expect(h).toContain('Solid. Approve once F1 and F6 are answered.')
    expect(h).toContain('class="mr-fl">F6</button>')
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

  it('splits the phone into an overview and a step page', async () => {
    const r = await review()
    const o = html(<ReviewPhone rv={staticRv(r)} mr={mr} back={() => {}} detail={() => {}} start={() => {}} />)
    expect(o).toContain('YOUR MOVE')
    expect(o).toContain('>Decide findings</button>')
    const w = html(<ReviewPhone rv={staticRv(r, { phoneWork: true })} mr={mr} back={() => {}} detail={() => {}} start={() => {}} />)
    expect(w).toContain('‹ !242')
    expect(w).toContain('finding 4 of 6')
    expect(w).toContain('mr-nx ph')
  })

  it('turns the overview button into the way back to a running or finished review', async () => {
    const r = await review()
    const seen: string[] = []
    const m = (rv: Review) => ({ picked: mr, rv: staticRv(rv), setTab: (t: string) => seen.push(t), a: { review: () => seen.push('start') } }) as unknown as M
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
