import { describe, expect, it } from 'vitest'
import { feed, type Snapshot } from './feed'
import { fixtureSource } from './fixtures'
import { answerOf } from './inbox'
import { scopeSnapshot } from './scope'
import { PANE_IDS } from './deskPanes'
import { deskFailed, deskPanesOf, failedOnly, inboxRows, missionUnitOf, tabBadges } from './tabRows'

const snapshot = async (): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(fixtureSource(), (x) => { box.s = x })()
  return box.s!
}

describe('tab badges count the rows of their page (item_292 AC3)', () => {
  it('Desk counts its failed rows and opens them; Ops has no badge', async () => {
    const s = await snapshot()
    const failed = deskFailed(deskPanesOf(s))
    expect(failed.map((w) => w.id)).toEqual(['run:0ff1ce01', 'mr:https://gitlab.example/lambda/-/merge_requests/230'])
    const b = tabBadges(s)
    expect(b.desk).toEqual({ n: 2, failed: true, href: '/desk?failed=1' })
    expect('ops' in b).toBe(false)
  })

  it('the failed-only Desk lists exactly the counted rows', async () => {
    const s = await snapshot()
    const shown = failedOnly(deskPanesOf(s))
    expect(PANE_IDS.flatMap((id) => shown[id]).length).toBe(tabBadges(s).desk!.n)
    expect(shown.done).toEqual([])
  })

  it('Inbox counts the To answer rows its page lists, mail included, in every scope and without the work feed', async () => {
    const s = await snapshot()
    expect(answerOf(s).some((r) => r.kind === 'mail')).toBe(true)
    for (const sc of ['all', 'work', 'perso'] as const) {
      const v = scopeSnapshot(s, sc)
      expect(tabBadges(v).inbox!.n).toBe(inboxRows(v).length)
    }
    const bare = { ...s, sections: { ...s.sections, work: undefined } } as unknown as Snapshot
    expect(tabBadges(bare).inbox!.n).toBe(inboxRows(bare).length)
  })

  it('Inbox leaves out a prompt row whose session no longer waits', async () => {
    const s = await snapshot()
    const prompts = inboxRows(s).filter((r) => r.kind === 'prompt')
    expect(prompts.length).toBeGreaterThan(0)
    const d = s.sections.dispatch!.data as { agents: Array<{ pid: number; state: string }> }
    const pid = Number(prompts[0].item.source.ref)
    const moved = { ...s, sections: { ...s.sections, dispatch: { ...s.sections.dispatch!, data: { ...d, agents: d.agents.map((a) => (a.pid === pid ? { ...a, state: 'working' } : a)) } } } } as Snapshot
    expect(inboxRows(moved).length).toBe(inboxRows(s).length - 1)
    expect(tabBadges(moved).inbox!.n).toBe(inboxRows(moved).length)
  })
})

describe('missionUnitOf (item_292 AC4)', () => {
  it('finds the mission row, else its latest linked row', async () => {
    const s = await snapshot()
    const p = deskPanesOf(s)
    const units = PANE_IDS.flatMap((id) => p[id])
    expect(missionUnitOf(units, '20261109-build-inbox-filters')?.id).toBe('mission:20261109-build-inbox-filters')
    const noGoal = units.filter((w) => w.kind !== 'mission')
    expect(missionUnitOf(noGoal, '20261109-build-fix-the-flaky-test')?.mission).toBe('20261109-build-fix-the-flaky-test')
    expect(missionUnitOf(units, 'nope')).toBeUndefined()
  })
})
