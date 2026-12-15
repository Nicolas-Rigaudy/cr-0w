import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { Chat } from './Chat'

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
