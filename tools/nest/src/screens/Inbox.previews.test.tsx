import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { hasPreviews, previewAnswer, previewBoardsOf } from '../data/inbox'
import type { GateQuestion, InboxItem, Mission } from '../data/types'
import type { DataSource } from '../data/source'
import { DataContext } from '../data/useData'
import { cardsOf, EMPTY } from '../ui/askCards'
import { Inbox, seedQuestions } from './Inbox'
import { arrowOf, stepOf } from './InboxBoards'

// item_487: a mission question whose choices carry a `preview` image answers on the boards
// of a crow ask (BoardStage), and its answer keeps the mission shape.
const theme = vi.hoisted(() => ({ v: 'gundam' }))
vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => theme.v }))

// Mission 20261218-design-pipeline-board v2 q1, as its run wrote it (mockup.v2.md): four
// choices, each with a board.
const M = '20261218-design-pipeline-board'
const Q1: GateQuestion = {
  id: 'q1', text: 'Which pipeline board?', blocking: true, recommended: 'b',
  choices: [
    { id: 'a', label: 'A. Stage columns', preview: 'outbox/shots/board-A.png' },
    { id: 'b', label: 'B. Stage strip', preview: 'outbox/shots/board-B.png' },
    { id: 'c', label: 'C. Grouped list', preview: 'outbox/shots/board-C.png' },
    { id: 'd', label: 'None of these: say what to change', preview: 'outbox/shots/board-now.png' },
  ],
}
// A fresh one (S4): three boards and a plain choice.
const F = '20261221-fresh-boards'
const FQ: GateQuestion = {
  id: 'q1', text: 'Which header?', blocking: true,
  choices: [
    { id: 'tall', label: 'Tall header', preview: 'outbox/shots/head-A.png' },
    { id: 'none', label: 'None of these' },
    { id: 'slim', label: 'Slim header', preview: 'outbox/shots/head-B.png', note: 'Fits the phone.' },
    { id: 'tabs', label: 'Tabbed header', preview: 'outbox/shots/head-C.png' },
  ],
}

const NOW = new Date(fixtureSource().now!())
const row = (mission: string, q: GateQuestion, state: InboxItem['state'] = 'open'): InboxItem => ({
  id: `${mission}/v2/q1`, mission, kind: 'design', project: 'cr-0w', type: 'choice', source: 'questions', version: 2,
  file: 'outbox/questions.json', ask: q.text, verbs: ['pick', 'answer'], blocking: true,
  artifacts: (q.choices ?? []).flatMap((c) => (c.preview ? [c.preview] : [])), state, created: '2026-12-21T09:50:12+01:00',
  answered: state === 'open' ? null : new Date(NOW.getTime() - 60_000).toISOString(),
} as InboxItem)

const source = async (rows: InboxItem[]): Promise<DataSource> => {
  const base = fixtureSource()
  const like = (await base.missions())[0]
  const missions = rows.map((r) => ({ ...like, id: r.mission, version: 2, state: 'waiting', project: 'cr-0w' }) as Mission)
  return fixtureSource([...(await base.missions()), ...missions], [...(await base.inbox()), ...rows])
}
const snapshot = async (src: DataSource): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(src, (x) => { box.s = x })()
  return box.s!
}
const at = (w: number, id: string) => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search: `?item=${encodeURIComponent(id)}`, pathname: '/inbox' })
}
const reader = (html: string) => html.slice(html.indexOf('id="rt"'))
const view = async (r: InboxItem, q: GateQuestion, w = 1440) => {
  at(w, r.id)
  seedQuestions(`${r.mission}/v${r.version}`, [q])
  const src = await source([r])
  return reader(renderToStaticMarkup(<DataContext.Provider value={src}><Inbox snap={await snapshot(src)} refresh={async () => {}} /></DataContext.Provider>))
}
afterEach(() => { vi.unstubAllGlobals(); theme.v = 'gundam' })

describe('previewBoardsOf (item_487)', () => {
  it('makes one board per choice with a preview, the plain choices beside them', () => {
    expect(hasPreviews(FQ)).toBe(true)
    expect(hasPreviews({ ...FQ, choices: [{ id: 'x', label: 'X' }] })).toBe(false)
    const b = previewBoardsOf(FQ)
    expect(b.design.letters).toEqual(['A', 'B', 'C'])
    expect(['A', 'B', 'C'].map((l) => b.design.file(l, ''))).toEqual(['outbox/shots/head-A.png', 'outbox/shots/head-B.png', 'outbox/shots/head-C.png'])
    expect([b.design.label('B'), b.design.note('B'), b.design.choice?.('B')]).toEqual(['Slim header', 'Fits the phone.', '2'])
    expect(b.design.extra).toEqual([{ id: '4', label: 'None of these' }])
    expect(b.real('4')?.id).toBe('none')
  })
  it('drops the board letter a label repeats and opens on the recommended board', () => {
    const b = previewBoardsOf(Q1)
    expect(b.design.letters).toEqual(['A', 'B', 'C', 'D'])
    expect(b.design.label('A')).toBe('Stage columns')
    expect(b.design.label('D')).toBe('None of these: say what to change')
    expect(b.design.recommend).toBe('B')
  })
})

describe('the answer of a board pick (item_487 AC2)', () => {
  it('writes the mission shape: pick, board comments, the general note', () => {
    const b = previewBoardsOf(Q1)
    const c = cardsOf({ ...EMPTY, picked: ['2'], notes: { '2': 'nicer, the boxes look a bit ugly' }, note: 'keep the colours' }, b.choices, true)
    expect(previewAnswer(c, b.real)).toBe('pick: b. b: nicer, the boxes look a bit ugly. keep the colours')
  })
  it('names a plain choice by its id and keeps a comment on a board left unpicked', () => {
    const b = previewBoardsOf(FQ)
    const c = cardsOf({ ...EMPTY, picked: ['4'], notes: { '1': 'too tall' } }, b.choices, true)
    expect(previewAnswer(c, b.real)).toBe('pick: none. A Tall header: too tall')
  })
  it('goes to the mission answer route, which records it under the question', async () => {
    const r = row(M, Q1)
    const src = await source([r])
    const b = previewBoardsOf(Q1)
    const text = previewAnswer(cardsOf({ ...EMPTY, picked: ['2'] }, b.choices, true), b.real)
    await src.actions.missionAnswer(M, r.id, 'pick', text, 2)
    expect((await src.inbox()).find((x: InboxItem) => x.id === r.id)?.state).toBe('answered')
  })
})

describe.each(['gundam', 'catppuccin'])('a mission question with previews (item_487 AC1, %s)', (t) => {
  it.each([1440, 390])('opens on the board viewer at %ipx', async (w) => {
    theme.v = t
    const html = await view(row(F, FQ), FQ, w)
    expect(html).toContain('class="bstage av')
    expect(html).toContain('class="av-film n3"')
    expect((html.match(/class="av-th/g) ?? []).length).toBe(3)
    expect(html).toContain('aria-label="Previous option"')
    expect(html).toContain('aria-label="Next option"')
    expect(html).toMatch(/aria-label="Zoom Option A/)
    // The plain choice stays an option beside the boards, a comment per board, Approve waits.
    expect(html).toMatch(/role="radio" aria-checked="false"[^>]*>None of these</)
    expect(html).toMatch(/placeholder="Comment on A \(optional\)"/)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Approve<\/button>/)
    // Not the old letter stage.
    expect(html).not.toContain('Pick A')
  })
  it('shows q1 of the design pipeline board on four boards, opening on the recommended one', async () => {
    theme.v = t
    const html = await view(row(M, Q1), Q1)
    expect(html).toContain('class="av-film n4"')
    expect(html).toMatch(/class="av-cap"><b class="bl">B<\/b><span class="bt">Stage strip<\/span><span class="btag rec">RECOMMENDED/)
  })
  it('shows an answered one read only, with its decision', async () => {
    theme.v = t
    const html = await view(row(M, Q1, 'answered'), Q1)
    expect(html).toContain('class="bstage av done')
    expect(html).toContain('class="bdone"')
    expect(html).not.toContain('>Approve<')
  })
})

describe('arrow keys between boards (item_487 AC1)', () => {
  const key = (k: string, mod = {}) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: null, ...mod })
  it('steps right and left, wrapping, and leaves modified keys alone', () => {
    const l = previewBoardsOf(FQ).design.letters
    expect(arrowOf(key('ArrowRight'))).toBe(1)
    expect(arrowOf(key('ArrowLeft'))).toBe(-1)
    expect(arrowOf(key('ArrowRight', { shiftKey: true }))).toBeUndefined()
    expect(arrowOf(key('a'))).toBeUndefined()
    expect(stepOf(l, 'A', 1)).toBe('B')
    expect(stepOf(l, 'C', 1)).toBe('A')
    expect(stepOf(l, 'A', -1)).toBe('C')
  })
})
