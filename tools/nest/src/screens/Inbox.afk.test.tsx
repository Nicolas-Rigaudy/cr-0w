import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiSource } from '../data/api'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import type { InboxItem } from '../data/types'
import { DataContext } from '../data/useData'
import { Inbox, questionsKey, seedQuestions } from './Inbox'

// An AFK decision reads from its own data (item_549): the row's file is the log its answer
// goes to ("## Answers from Nest"), never the document of the detail.
const theme = vi.hoisted(() => ({ v: 'gundam' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.v }))
const ID = 'afk:2026-12-23:cr-0w:12'
const Q = `Turn off the unused skills and connectors in cr-0w? ${'Long tail. '.repeat(20)}The end.`
const CONTEXT = 'Two lists:\n\n- 41 skills\n- 6 connectors\n\n| Part | Tokens |\n| --- | --- |\n| Skills | 9k |'
const view = { decision: { context: CONTEXT, recommend: 'Accept the list' }, question: { id: 'q1', text: Q, blocking: true, recommended: '1',
  choices: [{ id: '1', label: 'Accept the list', note: 'Saves 11k per session.' }, { id: '2', label: 'Skills only', note: 'Connectors stay.' }] } }
const row = (artifacts: string[]): InboxItem => ({ id: ID, mission: '', kind: 'afk', project: 'cr-0w', type: 'choice', source: 'afk', version: 0,
  file: 'decisions-2026-12-23.md', ask: `${Q.slice(0, 199)}…`, verbs: ['pick'], blocking: true, artifacts, state: 'open', created: '2026-12-23T09:00:00+01:00', answered: null }) as unknown as InboxItem
afterEach(() => { vi.unstubAllGlobals() })

const render = async (t: string, w: number, opts: { artifacts?: string[]; recommend?: string; loaded?: boolean } = {}) => {
  theme.v = t
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search: `?item=${encodeURIComponent(ID)}`, pathname: '/inbox' })
  const v = opts.recommend ? { decision: { ...view.decision, recommend: opts.recommend }, question: { ...view.question, recommended: undefined } } : view
  const q = await apiSource('/api', async () => new Response(JSON.stringify(v))).decisionQuestion!(ID)
  seedQuestions(questionsKey(row([])), opts.loaded === false ? [] : [q!])
  const s = { ...fixtureSource(), inbox: async () => [row(opts.artifacts ?? [])] }
  const box: { s?: Snapshot } = {}
  await feed(s, (x) => { box.s = x })()
  const html = renderToStaticMarkup(<DataContext.Provider value={s}><Inbox snap={box.s!} refresh={async () => {}} /></DataContext.Provider>)
  return html.slice(html.indexOf('id="rt"'))
}

describe.each(['gundam', 'modern'])('an AFK decision whose file holds only answers (%s)', (t) => {
  it.each([1440, 390])('shows the question, context, options and recommendation at %ipx', async (w) => {
    const html = await render(t, w)
    expect(html).toContain('The end.')
    expect(html).toContain('<li>41 skills</li>')
    expect(html).toContain('<td>Skills</td>')
    expect(html).toContain('Saves 11k per session.')
    expect(html).toContain('Connectors stay.')
    expect(html).toMatch(/recommended/i)
    expect(html).not.toMatch(/Loading decisions-|docpdf|docmd/)
  })
  it('never opens the answers log while the options load', async () => {
    expect(await render(t, 1440, { loaded: false })).not.toMatch(/Loading decisions-|docload|Report/)
  })
  it('offers the fuller document, closed, after the options', async () => {
    const html = await render(t, 1440, { artifacts: ['505/proposed-list.md'] })
    expect(html).toMatch(/aria-expanded="false"[^>]*>Open proposed-list\.md/)
    expect(html.indexOf('Open proposed-list.md')).toBeGreaterThan(html.indexOf('Connectors stay.'))
  })
  it('writes out a recommendation that names no option', async () => {
    expect(await render(t, 1440, { recommend: 'Wait for the measure' })).toContain('Wait for the measure')
  })
})
