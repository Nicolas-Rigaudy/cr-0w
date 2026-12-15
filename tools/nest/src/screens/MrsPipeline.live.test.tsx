import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import live from '../../fixtures/live/mr-row.json'
import { mrOf, mrReason, mrSub } from '../data/mrs'
import { Pipeline } from './MrsGundam'

// item_383 AC4: the row crow-mrs builds from a live forge reply (tests/test_crow_mrs.py keeps this file equal to
// it) reaches the Pipeline tab with its stages and failure, and its rows name the failed job.
describe('a live crow-mrs row in the Pipeline tab', () => {
  const r = mrOf(live)

  it('carries jobs, never the empty pipeline state', () => {
    expect(r.jobs?.length).toBeGreaterThan(0)
    const h = renderToStaticMarkup(<Pipeline r={r} now={new Date('2026-10-29T11:00:00Z')} />)
    expect(h).not.toContain('No pipeline details.')
    expect(h).toContain('Pipeline</span><span class="pc">#880</span>')
    expect(h).toContain('test</span><span class="sv">FAIL 1:15')
    expect(h).toContain('test (test): script failure')
  })

  it('says why it needs the owner: the failed job, not the job allowed to fail, then the threads', () => {
    expect(mrReason(r)).toEqual(['pipeline failed: test', '1 thread open'])
    expect(mrSub(r)).toBe('demo-service, pipeline failed: test, 1 thread open')
  })
})
