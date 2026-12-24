import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fixtureSource } from '../data/fixtures'
import type { Dispatch } from '../data/live'
import { actionStore } from '../data/useAction'
import type { Confirm } from '../ui/Sheet'
import { moveMission, Queue, type OpsAct } from './Ops'
import { cutId, moveId, rescueConfirm, startRescue } from './rescue'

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

describe('rescue row and sheet (item_366)', () => {
  const draw = (g: boolean, busy = '') => renderToStaticMarkup(<Queue queue={[]} qsum="" now={NOW} slots={{ busy: 0, max: 2 }} src={fixtureSource()} g={g}
    act={nop} busyAs={() => busy} said={null} onCancel={nop} onRoutine={nop} onEdit={nop} onSkip={nop}
    cuts={[{ account: 'work', n: 2 }]} onRescue={nop} />)

  it('shows the account, the count and a button in both views; busy locks it', () => {
    for (const g of [false, true]) {
      expect(draw(g)).toContain('work: 2 sessions cut by the limit')
      expect(draw(g)).toContain('aria-label="Rescue work"')
      expect(draw(g)).not.toContain('og-go')
      expect(draw(g, 'Checking…')).toMatch(/aria-label="Rescue work" disabled=""/)
    }
  })

  it('names every session, says which open ones get closed, and moves to the pick or the named target', async () => {
    const to: string[] = []
    const c = rescueConfirm({ source: 'work', target: 'main', left: [], sessions: [
      { id: 'a', cwd: '/src/infra', why: 'open (working)', prompt: 'plan the backup', open: true },
      { id: 'b', cwd: '/src/infra', why: '', prompt: 'plan the backup', open: false },
    ] }, (t) => { to.push(t) })
    expect(c.target.map(([k]) => k)).toEqual(['1', '2'])
    expect(c.target[0][1]).toBe('infra: plan the backup · open (working)')
    expect(c.target[1][1]).toBe('infra: plan the backup · cut off')
    expect(c.note).toContain('1 session still open on work')
    await c.run('spare')
    await c.run()
    expect(to).toEqual(['spare', 'main'])
  })

  it('moves while the refresh after the preview is still pending', async () => {
    const store = actionStore<null>(() => new Promise<void>(() => {}))
    const act: OpsAct = (id, _at, _busy, _say, call) => { if (!store.pending(id)) void store.run(id, call) }
    const cut = { account: 'work', n: 1 }
    const moved: unknown[] = [], said: string[] = []
    let sheet: Confirm | undefined
    startRescue(cut, {
      act, say: (t) => { said.push(t) }, ask: (c) => { sheet = c },
      preview: async () => ({ source: 'work', target: 'main', left: [], sessions: [{ id: 'a', cwd: '/src/infra', why: '', prompt: '', open: false }] }),
      move: async (...a) => { moved.push(a); return { ok: true, message: 'moved 1 session' } as never },
    })
    await new Promise((r) => setTimeout(r))
    expect(store.pending(cutId(cut))).toBe(true)
    await sheet!.run()
    await new Promise((r) => setTimeout(r))
    expect(moved).toEqual([['work', 'main', ['a']]])
    expect(said).toEqual(['moved 1 session'])
  })

  it('keeps the row busy during the move', () => {
    const cut = { account: 'work', n: 1 }
    const html = renderToStaticMarkup(<Queue queue={[]} qsum="" now={NOW} slots={{ busy: 0, max: 2 }} src={fixtureSource()} g
      act={nop} busyAs={(id) => (id === moveId(cut) ? 'Moving…' : '')} said={null} onCancel={nop} onRoutine={nop} onEdit={nop} onSkip={nop}
      cuts={[cut]} onRescue={nop} />)
    expect(html).toMatch(/aria-label="Rescue work" disabled=""/)
    expect(html).toContain('Moving…')
  })
})
