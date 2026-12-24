import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fixtureSource } from '../data/fixtures'
import type { OpsLane } from '../data/ops'
import { landing, startText, whyText } from '../data/startWhen'
import { DataContext } from '../data/useData'
import { Lands, StartCard } from './StartCard'

const now = new Date('2026-11-09T16:10:00+01:00')
const at = (h: number) => new Date(now.getTime() + h * 3600_000).toISOString()

describe('Start card (item_443)', () => {
  it('is a dialog with the kinds of work and a start per choice', async () => {
    const src = fixtureSource()
    const p = await src.actions.itemPrompt('demo', 'item_7_do_the_thing')
    const html = renderToStaticMarkup(<DataContext.Provider value={src}><StartCard p={p} now={now} onClose={() => {}} onSession={() => {}} onQueued={() => {}} /></DataContext.Provider>)
    expect(html).toContain('role="dialog"')
    for (const t of ['With me', 'On its own', 'Now', 'Next free slot', 'Tonight · AFK', 'Every day', 'Where it lands']) expect(html).toContain(`>${t}<`)
    expect(html.match(/checking…/g)).toHaveLength(4)
  })

  it('words the expected start', () => {
    const p = { project: 'demo', account: 'work' }
    expect(startText({ ...p, expected_start: at(0) }, now)).toBe('now ·\u00a0work')
    expect(startText({ ...p, expected_start: at(2) }, now)).toMatch(/^\d\d:\d\d ·\u00a0work$/)
    expect(startText({ ...p, expected_start: at(2) }, now, true)).toMatch(/^not before \d\d:\d\d ·\u00a0work$/)
    expect(startText({ ...p, expected_start: at(30) }, now)).toMatch(/^[A-Z][a-z]{2} \d\d:\d\d ·\u00a0work$/)
    expect(startText({ project: 'demo', reason: 'after x' }, now)).toBe('time unknown')
    expect([whyText({ project: 'd', reason: 'now' }), whyText({ project: 'd', reason: 'after x' })]).toEqual(['', 'after x'])
  })

  it('marks the pick on the row of its account, clear of the other bars', () => {
    const lane = { id: 'r', kind: 'run', state: 'run', account: 'work', title: 'live run', spans: [{ state: 'working', start: at(-3), end: at(0) }] } as unknown as OpsLane
    const queue = [{ kind: 'mission' as const, id: 'm', title: 'planned', account: 'work', expected_start: at(2) }]
    const l = landing({ lanes: [lane], queue }, { project: 'demo', account: 'work', expected_start: at(2) }, now)
    expect(l.rows.map((r) => [r.account, r.bars.map((b) => b.key)])).toEqual([['work', ['this', 'r']], ['work', ['m']]])
    expect(l.rows[0].bars[0].from).toBeCloseTo(3 / 7)
    for (const h of [0, 8, 24]) {
      const b = landing({ lanes: [], queue: [] }, { project: 'demo', expected_start: at(h) }, now).rows[0].bars[0]
      expect(b.from).toBeGreaterThan(0)
      expect(b.to).toBeLessThan(1)
    }
  })

  it('leaves the mark out when core knows no start', () => {
    expect(landing({ lanes: [], queue: [] }, { project: 'demo' }, now).rows).toEqual([])
    expect(renderToStaticMarkup(<Lands ops={{ lanes: [], queue: [] }} p={{ project: 'demo' }} now={now} />)).toContain('No expected start yet')
  })
})
