import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fixtureSource } from '../data/fixtures'
import type { Dispatch } from '../data/live'
import { moveMission, Queue } from './Ops'

const NOW = new Date('2026-11-09T14:00:00Z')
// The two held missions (item_439) head the fixture queue; the order checks follow the three others.
const HELD = ['20261109-build-report-export', '20261109-research-vault-search']
const ids = async (src = fixtureSource()) =>
  (await src.ops('day=2026-11-09')).queue.filter((q) => q.kind === 'mission' && !HELD.includes(q.id)).map((q) => q.id)
const [A, B, C] = ['20261109-refresh-docs', '20261109-mail-team-bricks', '20261109-optional-tool-bricks']
const nop = () => {}

describe('Ops queue order (item_272)', () => {
  it('moves up, down, to a place and next; the ops answer follows', async () => {
    const src = fixtureSource()
    expect(await ids(src)).toEqual([A, B, C])
    await src.actions.missionMove(C, 'up')
    expect(await ids(src)).toEqual([A, C, B])
    await src.actions.missionMove(A, 'down')
    expect(await ids(src)).toEqual([C, A, B])
    await src.actions.missionMove(C, 9)
    expect(await ids(src)).toEqual([A, B, C])
    await src.actions.missionNext(B)
    expect(await ids(src)).toEqual([B, A, C])
    const q = (await src.ops('day=2026-11-09')).queue
    expect(q.map((x) => x.kind)).toEqual(['mission', 'mission', 'mission', 'mission', 'mission', 'launch', 'routine', 'afk'])
  })

  it('refuses like core: unknown 404, not a mission 409, place 0 400', async () => {
    const src = fixtureSource()
    await expect(src.actions.missionMove('nope', 1)).rejects.toMatchObject({ status: 404 })
    await expect(src.actions.missionNext('crow-retro.timer')).rejects.toMatchObject({ status: 409 })
    await expect(src.actions.missionMove(A, 0)).rejects.toMatchObject({ status: 400 })
  })

  it('start now takes the mission off the queue and adds a run past the cap', async () => {
    const src = fixtureSource()
    const slots = async () => ((await src.section('dispatch')).data as Dispatch).slots
    const before = await slots()
    await src.actions.missionStart(B)
    expect(await ids(src)).toEqual([A, C])
    expect((await slots()).busy).toBe(before.busy + 1)
  })

  it('draws grip, place, arrows and RUN ▾ on mission rows; slots 3/2 shows over cap', async () => {
    const src = fixtureSource()
    const queue = (await src.ops('day=2026-11-09')).queue
    const html = renderToStaticMarkup(<Queue queue={queue} qsum="3 missions · 1 routine" now={NOW} slots={{ busy: 3, max: 2 }} src={src}
      act={nop} busyAs={() => ''} said={null} onCancel={nop} onRoutine={nop} onEdit={nop} onSkip={nop} />)
    expect(html.match(/class="ops-grip"/g)).toHaveLength(5)
    expect(html.match(/RUN ▾/g)).toHaveLength(5)
    expect(html).toContain('Drag ⠿ or use ▲ ▼ to reorder.')
    expect(html).toContain('class="ops-slots over">slots 3/2<span class="ops-busy"> over cap</span>')
    expect(html).toMatch(/aria-label="Move Export reports as CSV up" disabled=""/)
    expect(html).toMatch(/aria-label="Move Optional tool bricks down" disabled=""/)
    expect(html).not.toMatch(/aria-label="Move Mail, team and vault bricks (up|down)" disabled/)
  })

  it('a pending row reads its verb and locks the order; a refusal shows in the status line (item_377)', async () => {
    const src = fixtureSource()
    const queue = (await src.ops('day=2026-11-09')).queue
    const html = renderToStaticMarkup(<Queue queue={queue} qsum="" now={NOW} slots={{ busy: 1, max: 2 }} src={src}
      act={nop} busyAs={(id) => (id === `mission:${B}` ? 'Starting…' : '')} said={{ text: 'no free slot', f: true, at: 'queue' }}
      onCancel={nop} onRoutine={nop} onEdit={nop} onSkip={nop} />)
    expect(html).toContain('aria-busy="true">STARTING…</button>')
    expect(html).toMatch(/aria-label="Move Mail, team and vault bricks up" disabled=""/)
    expect(html).toContain('<div class="ops-said c-f" role="status">no free slot</div>')
  })

  it('the move patch reorders missions and keeps other rows in place', async () => {
    const queue = (await fixtureSource().ops('day=2026-11-09')).queue
    const order = (v: typeof queue) => v.map((q) => q.id)
    expect(order(moveMission(queue, C, 'up')).slice(2, 5)).toEqual([A, C, B])
    expect(order(moveMission(queue, B, 1)).slice(0, 5)).toEqual([B, ...HELD, A, C])
    expect(moveMission(queue, HELD[0], 'up')).toBe(queue)
    expect(moveMission(queue, C, 9)).toBe(queue)
    expect(moveMission(queue, A, 'down').map((q) => q.kind)).toEqual(queue.map((q) => q.kind))
  })
})
