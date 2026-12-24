import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiSource } from '../data/api'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import type { InboxItem } from '../data/types'
import { DataContext } from '../data/useData'
import { ApprovalActs } from '../ui/Approval'
import { answerable, current } from '../ui/answer'
import { Inbox } from './Inbox'

// A work approval (item_175): the whole text, and Approve only once its end was on screen.
const theme = vi.hoisted(() => ({ v: 'gundam' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.v }))
const TEXT = `Subject: Delivery\n\n${'A paragraph of the draft. '.repeat(400)}\nThe last line.`
const row = (o: Partial<InboxItem> = {}): InboxItem => ({
  id: 'approval/a1', mission: '', kind: 'approval', project: 'app', type: 'approval', source: 'approval', version: 0, file: '',
  ask: 'Send mail: a@example.com', verbs: ['approve', 'reject'], blocking: true, artifacts: [], state: 'open',
  created: '2026-12-23T09:00:00+01:00', answered: null,
  approval: { action: 'mail', target: 'a@example.com', text: TEXT, hash: 'h1', until: '2026-12-23T09:30:00+01:00' }, ...o,
})
const push = row({ id: 'approval/p1', ask: 'Push: origin/topic', approval: { action: 'push', target: 'origin/topic', hash: 'h2', until: '',
  text: 'Branch  topic\nRemote  origin  git@example.com:app.git\n\nCommits (1)\nabc1234 add the lamp', command: 'git push origin abc:refs/heads/topic', cwd: '/src/app' } })
afterEach(() => { vi.unstubAllGlobals() })

const render = async (t: string, w: number, r: InboxItem) => {
  theme.v = t
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search: `?item=${encodeURIComponent(r.id)}`, pathname: '/inbox' })
  const s = { ...fixtureSource(), inbox: async () => [r] }
  const box: { s?: Snapshot } = {}
  await feed(s, (x) => { box.s = x })()
  const html = renderToStaticMarkup(<DataContext.Provider value={s}><Inbox snap={box.s!} refresh={async () => {}} /></DataContext.Provider>)
  return html.slice(html.indexOf('id="rt"'))
}
const APPROVE = /<button[^>]*>Approve<\/button>/g

describe.each(['gundam', 'modern', 'catppuccin'])('a work approval (%s)', (t) => {
  it.each([1440, 390])('shows the mail in full with Approve held at %ipx', async (w) => {
    const html = await render(t, w, row())
    expect(html).toContain(TEXT)
    const ok = html.match(APPROVE)
    expect(ok).toHaveLength(1)
    expect(ok![0]).toContain('disabled')
    expect(html.match(/>Reject<\/button>/g)).toHaveLength(1)
    expect(html).toContain('Read to the end to approve')
  })
  it('shows the branch, the commits, the remote and the command of a push', async () => {
    const html = await render(t, 1440, push)
    for (const s of ['Branch  topic', 'git@example.com:app.git', 'abc1234 add the lamp', 'git push origin abc:refs/heads/topic', '/src/app']) expect(html).toContain(s)
  })
})

describe('Approve', () => {
  const acts = (seen?: string, r = row()) => renderToStaticMarkup(<ApprovalActs r={r} seen={{ hash: seen, mark: () => {} }}
    a={{ text: '', setText: () => {}, busy: false, error: '', newer: false, send: async () => true, item: r, mission: undefined }} />)
  it('opens for the text that was read, not for a changed one', () => {
    expect(acts('h1').match(APPROVE)![0]).not.toContain('disabled')
    expect(acts('h0').match(APPROVE)![0]).toContain('disabled')
    expect(acts('h1', row({ state: 'answered' }))).toBe('')
  })
  it('never moves to another approval', () => {
    expect(answerable(row(), undefined)).toBe(true)
    expect(current([row({ state: 'answered' }), push], row())).toBeUndefined()
  })
})

describe('approvalAnswer', () => {
  it('posts the verb, the hash and the note', async () => {
    const f = vi.fn(async (_u: string, _o?: RequestInit) => new Response('{}'))
    await apiSource('/api', f as unknown as typeof fetch).actions.approvalAnswer('a1', 'reject', 'h1', 'too long')
    expect(String(f.mock.calls[0][0])).toBe('/api/approvals/a1/answer')
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ verb: 'reject', hash: 'h1', note: 'too long' })
  })
  it('passes a 409 on', async () => {
    const src = apiSource('/api', async () => new Response(JSON.stringify({ error: 'the text changed' }), { status: 409 }))
    await expect(src.actions.approvalAnswer('a1', 'approve', 'h0', '')).rejects.toMatchObject({ status: 409 } satisfies Partial<ApiError>)
  })
})
