import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Chat, targetOf } from './Chat'

const snapshot = async (src: ReturnType<typeof fixtureSource>): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(src, (x) => { box.s = x })()
  return box.s!
}
const refresh = async () => {}

afterEach(() => { vi.unstubAllGlobals() })

describe('mission chat like a session (item_447)', () => {
  const html = (src: ReturnType<typeof fixtureSource>, s: Snapshot, mission: string) => {
    vi.stubGlobal('location', { search: '', pathname: '/desk' })
    return renderToStaticMarkup(<DataContext.Provider value={src}><Chat snap={s} refresh={refresh} target={{ mission }} log={<div />} /></DataContext.Provider>)
  }

  it('docks the open ask with Open boards and Answer here above the box', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const asks = s.inbox.filter((r) => r.state === 'open' && r.type !== 'fyi' && r.mission && r.verbs.some((v) => ['answer', 'msg', 'dig', 'change'].includes(v)))
    const m = s.missions.find((x) => asks.some((r) => r.mission === x.id))!
    expect(m).toBeDefined()
    const h = html(src, s, m.id)
    expect(h).toMatch(/Open (boards|in Inbox)<\/button>/)
    expect(h).toContain('>Answer here</button>')
    expect(h).toContain('>Chat</button>')
  })

  it('leaves a note for the next run when nothing is asked', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const m = s.missions.find((x) => !['done', 'failed', 'cancelled'].includes(x.state)
      && !s.inbox.some((r) => r.mission === x.id && r.state === 'open' && r.type !== 'fyi'))!
    expect(m).toBeDefined()
    const h = html(src, s, m.id)
    expect(h).toContain('Message the mission (a note for its next run)')
    expect(h).not.toMatch(/<textarea[^>]*disabled/)
    await src.actions.missionNote(m.id, 'keep the old API')
    expect((globalThis as { nestLastAnswer?: { text: string } }).nestLastAnswer?.text).toBe('keep the old API')
  })
})

describe('mission box on a live linked session (item_472)', () => {
  const linked = async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const m = s.missions.find((x) => !['done', 'failed', 'cancelled'].includes(x.state)
      && !s.inbox.some((r) => r.mission === x.id && r.state === 'open' && r.type !== 'fyi'))!
    const work = (s.sections.work!.data as Array<Record<string, unknown>>).map((w) => (w.id === 'session:4242' ? { ...w, mission: m.id } : w))
    const snap: Snapshot = { ...s, missions: s.missions.map((x) => (x.id === m.id ? { ...x, runs: [] } : x)), sections: { ...s.sections, work: { ...s.sections.work!, data: work } } }
    return { snap, m }
  }

  it('tells the session and reads its conversation, so a sent turn shows delivered', async () => {
    const { snap, m } = await linked()
    const t = targetOf(snap, { mission: m.id })
    expect(t.agent?.pid).toBe(4242)
    expect(t.read).toEqual({ pid: 4242 })
  })

  it('keeps the mission conversation while an Inbox ask is open', async () => {
    const { snap, m } = await linked()
    const ask = { ...snap.inbox.find((r) => r.state === 'open' && r.type !== 'fyi')!, mission: m.id }
    const t = targetOf({ ...snap, inbox: [...snap.inbox, ask] }, { mission: m.id })
    expect(t.read).toEqual({ mission: m.id })
    expect(t.agent?.kind).not.toBe('session')
  })
})
