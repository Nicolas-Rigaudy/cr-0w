import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { designOf, doneToday, kindOf, kindWord, type AnswerRow } from '../data/inbox'
import type { InboxItem } from '../data/types'
import { DataContext } from '../data/useData'
import { EMPTY, type CardState } from '../ui/askCards'
import { Desk } from './Desk'
import { AskCardList, Inbox, ReplyBox, Thread, type MailState } from './Inbox'

const snapshot = async (): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(fixtureSource(), (x) => { box.s = x })()
  return box.s!
}
// Width of the screen under test: phone below 600px, fold up to 1100px, laptop above.
const at = (w: number) => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search: '', pathname: '/' })
}
const render = (el: React.ReactElement) => renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}>{el}</DataContext.Provider>)
const refresh = async () => {}

afterEach(() => { vi.unstubAllGlobals() })

describe('Inbox to answer (item_204)', () => {
  it('lists questions then mail in the board row, no failed work (owner 2026-11-16)', async () => {
    at(707)
    const html = render(<Inbox snap={await snapshot()} refresh={refresh} />)
    const list = html.slice(html.indexOf('class="alist"'), html.indexOf('Waiting on others'))
    const titles = [...list.matchAll(/class="irow[^"]*".*?<b>(.*?)<\/b>/g)].map((m) => m[1])
    expect(html).toContain('<span>Done today</span>')
    expect(titles.length).toBeGreaterThan(2)
    expect(titles).not.toContain('night job')
    expect(titles.some((t) => t.startsWith('!230'))).toBe(false)
    expect(titles.slice(-2)).toEqual(['Invoice to check', 'Contract renewal'])
    expect(html).toContain('<span>To answer</span><span class="num">' + titles.length + '</span>')
  })

  it('draws each row on two lines: kind icon, title, kind · source · status (board 223-B)', async () => {
    at(707)
    const html = render(<Inbox snap={await snapshot()} refresh={refresh} />)
    const list = html.slice(html.indexOf('class="alist"'), html.indexOf('Waiting on others'))
    const rows = list.split('<button').slice(1)
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows) {
      expect(r).toMatch(/<span class="ic k-[a-z]+"><svg/)
      expect(r).toMatch(/<span class="t"><b>[^<]+<\/b><span>/)
    }
    expect(list).toContain('<b>fix timeout</b><span>ask · session · lambda · asks Bash</span>')
    expect(list).toContain('session · website · asks AskUserQuestion')
    expect(list).toMatch(/<span>(decision|approval|doc review|design review) · /)
    expect(list).toContain('mail · Accounting · flagged')
    expect(list).toContain('Legal · important')
  })

  it('adds the why to a waiting run, only when it has one (owner 2026-11-16)', async () => {
    at(707)
    const s = await snapshot()
    const run = (id: string, title: string, why?: string) =>
      ({ id, kind: 'run', project: 'cr-0w', state: 'needs', title, since: '2026-11-09T09:00:00+01:00', why, source: { section: 'dispatch', ref: id } })
    const data = [...(s.sections.work!.data as unknown[]), run('run:r1', 'nightly', 'asks Edit'), run('run:r2', 'backup')]
    const html = render(<Inbox snap={{ ...s, sections: { ...s.sections, work: { ...s.sections.work!, data } } }} refresh={refresh} />)
    expect(html).toContain('<b>nightly</b><span>ask · run · cr-0w · asks Edit</span>')
    expect(html).toContain('<b>backup</b><span>ask · run · cr-0w</span>')
  })
})

describe('Inbox layout B (item_223, item_191)', () => {
  it('shows the kind rail and the Reports log on the laptop, three columns', async () => {
    at(1440)
    const html = render(<Inbox snap={await snapshot()} refresh={refresh} />)
    expect(html).toContain('class="desk ibx ib-lp"')
    expect(html).toContain('aria-label="Kinds"')
    for (const k of ['All', 'Decisions', 'Reviews', 'Approvals', 'Asks', 'Mail', 'Follow-ups']) expect(html).toContain(`<span>${k}</span>`)
    expect(html).toMatch(/href="\/reports"/)
    expect(html).toContain('read only</span>')
    expect(html).toContain('Waiting on others')
    expect(html).toContain('id="rt"')
    expect(html).toContain('→ ')
  })

  it('shows kind chips and no open sheet on the phone, never a failed item', async () => {
    at(368)
    const html = render(<Inbox snap={await snapshot()} refresh={refresh} />)
    expect(html).toContain('class="desk ibx ib-ph"')
    expect(html).toContain('class="ichip on"')
    expect(html).toContain('Mail 2')
    expect(html).not.toContain('role="dialog"')
    expect(html).not.toContain('night job')
  })

  it('opens the reading pane on the first row with its verbs and Hide on the fold', async () => {
    at(707)
    const html = render(<Inbox snap={await snapshot()} refresh={refresh} />)
    expect(html).toContain('class="desk ibx ib-in"')
    // The first row is a doc review: its composer takes a general note (item_351).
    expect(html).toContain('placeholder="General note (optional)"')
    expect(html).toContain('>Hide</button>')
  })
})

describe('Inbox flip stage (item_211, board 211-B)', () => {
  it('opens a design review on its first option with thumbnails, scenarios and Pick', async () => {
    at(1440)
    const s = await snapshot()
    // Make the design review the oldest row, so the reading pane opens on it.
    const inbox = s.inbox.map((r) => (r.source === 'mockup' ? { ...r, created: '2026-11-01T08:00:00+01:00' } : r))
    const html = render(<Inbox snap={{ ...s, inbox }} refresh={refresh} />)
    expect(html).toContain('design review · ')
    expect(html).toContain('3 options × 2 scenarios')
    expect(html).toContain('class="stage"')
    expect(html).toContain('Click to zoom')
    expect(html).toContain('aria-label="Zoom option A')
    expect(html).toContain('<b class="lt">A</b>')
    expect(html).toMatch(/<img src="data:image\/svg\+xml,/)
    for (const s of ['boot frame', 'dark room']) expect(html).toContain(`<span>${s}</span>`)
    expect(html).toContain('>Pick A</button>')
    // Labels, notes and the recommended option come from the compare spec.
    expect(html).toContain('<b>A · Quiet line</b><span class="tag">recommended</span>')
    expect(html).toContain('One muted line under the logo.')
  })

  it('opens a linked design review in the phone sheet with letter chips', async () => {
    at(368)
    vi.stubGlobal('location', { search: '?item=20261109-fix-push-token-refresh/v1', pathname: '/inbox' })
    const html = render(<Inbox snap={await snapshot()} refresh={refresh} />)
    expect(html).toContain('role="dialog"')
    expect(html).toContain('tap image to zoom')
    expect(html).toContain('class="thumb on"')
    expect(html).toContain('>Pick A</button>')
  })

  it('reads option letters and scenarios from the file names', () => {
    const d = designOf({ artifacts: ['o/x-A-day.png', 'o/x-B-day.png', 'o/x-A-night.png', 'o/notes.md'] } as InboxItem)
    expect(d.letters).toEqual(['A', 'B'])
    expect(d.scenarios).toEqual(['day', 'night'])
    expect(d.file('B', 'night')).toBe('o/x-B-day.png')
    expect(designOf({ artifacts: ['one.png', 'two.png'] } as InboxItem).letters).toEqual(['A', 'B'])
  })

  it('reads labels, rows and the recommendation from a compare spec', () => {
    const d = designOf({
      artifacts: [],
      compare: { question: 'q', recommend: 'Loud', rows: ['day', 'night'], options: [
        { label: 'Quiet', note: '', images: ['outbox/q-day.png', null] },
        { label: 'Loud', note: 'big', images: ['outbox/l-day.png', 'outbox/l-night.png'] }] },
    } as unknown as InboxItem)
    expect(d.letters).toEqual(['A', 'B'])
    expect(d.scenarios).toEqual(['day', 'night'])
    expect(d.recommend).toBe('B')
    expect([d.label('B'), d.note('B'), d.note('A')]).toEqual(['Loud', 'big', undefined])
    expect(d.file('B', 'night')).toBe('outbox/l-night.png')
    expect(d.file('A', 'night')).toBe('outbox/q-day.png')
  })
})

describe('Inbox kinds and Done today', () => {
  const item = (over: Partial<InboxItem>): InboxItem => ({
    id: 'm/v1', mission: 'm', project: 'p', version: 1, file: 'f.md', ask: 'a', type: 'choice', source: 'questions',
    verbs: ['pick'], artifacts: [], state: 'open', created: '2026-11-25T08:00:00+01:00', answered: null, ...over,
  } as InboxItem)
  const ask = (r: InboxItem): AnswerRow => ({ key: r.id, kind: 'ask', at: r.created, item: r })

  it('maps each row to one kind', () => {
    expect(kindOf(ask(item({ type: 'choice' })))).toBe('decision')
    expect(kindOf(ask(item({ type: 'approval', source: 'plan' })))).toBe('approval')
    expect(kindWord(ask(item({ type: 'review', source: 'report' })))).toBe('doc review')
    expect(kindWord(ask(item({ type: 'choice', source: 'mockup', artifacts: ['a.png', 'b.png'] })))).toBe('design review')
    expect(kindWord(ask(item({ type: 'choice', artifacts: ['x-A.png', 'x-B.png'] })))).toBe('design review')
    expect(kindOf(ask(item({ type: 'needs-input' })))).toBe('ask')
  })

  it('keeps rows answered or hidden today, newest first', () => {
    const now = new Date('2026-11-25T18:00:00+01:00')
    const rows = [
      item({ id: 'a', state: 'answered', answered: '2026-11-25T09:00:00+01:00' }),
      item({ id: 'b', state: 'dropped', answered: '2026-11-25T11:00:00+01:00' }),
      item({ id: 'c', state: 'answered', answered: '2026-11-24T11:00:00+01:00' }),
      item({ id: 'd', state: 'open' }),
      item({ id: 'e', type: 'fyi', state: 'answered', answered: '2026-11-25T10:00:00+01:00' }),
    ]
    expect(doneToday(rows, now).map((r) => r.id)).toEqual(['b', 'a'])
  })
})

describe('Desk without flagged mail (item_204)', () => {
  it('keeps the failed run that left Inbox (owner 2026-11-16)', async () => {
    at(707)
    expect(render(<Desk snap={await snapshot()} refresh={refresh} />)).toContain('night job')
  })

  it('shows no mail group at any width', async () => {
    for (const w of [368, 707, 1440]) {
      at(w)
      const html = render(<Desk snap={await snapshot()} refresh={refresh} />)
      expect(html).not.toContain('Flagged mail')
      expect(html).not.toContain('Invoice to check')
    }
  })
})

describe('crow ask cards (item_349, option A)', () => {
  const choices = [{ id: '1', label: 'Stale worktrees' }, { id: '2', label: 'Expiring logins' }, { id: '3', label: 'Disk space' }]
  const q = { id: 'ask', text: 'Which checks?', blocking: true, choices, recommended: '2', multi: true, other: true }
  const cards = (s: CardState, multi = true) =>
    renderToStaticMarkup(<AskCardList q={{ ...q, multi }} choices={choices} s={s} set={() => {}} busy={false} />)

  it('picks nothing at first and tags the recommended option without a border class', () => {
    const html = cards(EMPTY)
    expect(html).not.toContain('aria-checked="true"')
    expect(html.match(/role="checkbox"/g)).toHaveLength(4)
    expect(html).toContain('<span class="tag">recommended</span>')
    expect(html).not.toMatch(/class="opt[^"]*rec/)
    expect(html).not.toContain('Note on this pick')
    expect(html).toContain('aria-label="General note"')
  })

  it('shows a note field under each picked card and the Other text when ticked', () => {
    const html = cards({ ...EMPTY, picked: ['1', '3'], notes: { 1: '30 days' }, other: true, otherText: 'Backups' })
    expect(html.match(/aria-checked="true"/g)).toHaveLength(3)
    expect(html.match(/placeholder="Note on this pick \(optional\)"/g)).toHaveLength(2)
    expect(html).toContain('value="30 days"')
    expect(html).toContain('value="Backups"')
  })

  it('uses radio cards on a single-pick ask', () => {
    const html = cards(EMPTY, false)
    expect(html).toContain('role="radiogroup"')
    expect(html).not.toContain('role="checkbox"')
  })
})

describe('Mail in the Inbox (item_224)', () => {
  const state = (over: Partial<MailState> = {}): MailState => ({
    thread: undefined, error: undefined, text: '', setText() {}, all: false, setAll() {}, busy: false, save: async () => {}, note: null, ...over,
  })
  it('reads the thread newest first, opens the newest and dims quoted lines', async () => {
    const t = await fixtureSource().actions.mailThread('mail-1')
    const html = renderToStaticMarkup(<Thread m={state({ thread: t })} />)
    expect(html).toContain('aria-label="Thread"')
    expect((html.match(/class="mmsg/g) ?? []).length).toBe(t.messages.length)
    expect(html).toContain('class="mmsg on"')
    expect(html).toContain(`<b>${t.messages[0].from}</b>`)
    expect(html).toContain('aria-expanded="false"')
  })
  it('splits quoted lines into a blockquote', () => {
    const t = { subject: 's', messages: [{ at: '2026-12-01T09:00:00Z', from: 'A', address: 'a@x', to: 'me', cc: '', body: 'Oui.\n> avant\n> encore' }] }
    const html = renderToStaticMarkup(<Thread m={state({ thread: t })} />)
    expect(html).toContain('<p>Oui.</p><blockquote>avant\nencore</blockquote>')
  })
  it('shows loading and error states', () => {
    expect(renderToStaticMarkup(<Thread m={state()} />)).toContain('Reading the thread')
    expect(renderToStaticMarkup(<Thread m={state({ error: 'boom' })} />)).toContain('role="alert"')
  })
  it('keeps the reply editable with reply all and the saved note', () => {
    const html = renderToStaticMarkup(<ReplyBox m={state({ text: 'Merci', note: { id: 'mail-1', ok: true, text: 'draft saved in Outlook Drafts, nothing sent' } })} />)
    expect(html).toContain('aria-label="Reply"')
    expect(html).toContain('>Merci</textarea>')
    expect(html).toContain('Reply all')
    expect(html).toContain('role="status"')
  })
  it('saves a draft in the fixtures and refuses an empty one', async () => {
    const act = fixtureSource().actions
    await expect(act.mailDraft('mail-1', 'Merci', true)).resolves.toMatchObject({ message: expect.stringContaining('reply all') })
    await expect(act.mailDraft('mail-1', ' ', false)).rejects.toThrow()
  })
})

// item_238: follow-ups list under Waiting on others, most overdue first, outside To answer.
describe('Inbox waiting on others (item_238)', () => {
  const fu = (id: string, ask: string, overdue: number | null, due: string | null) => ({
    id, mission: '', kind: 'followup', project: 'lambda', type: 'followup', source: 'followup', version: 0, file: '', ask,
    verbs: [], blocking: false, artifacts: [], state: 'open', created: '2026-12-01T00:00:00+01:00', answered: null,
    followup: { who: 'Alex', expected: 'the list', due, overdue_days: overdue, since: '2026-12-01', origin: 'threads:59', answer: 'edit or remove the source line' },
  }) as InboxItem

  for (const w of [707, 1440]) {
    it(`lists them in core order at ${w}px and leaves To answer alone`, async () => {
      at(w)
      const s = await snapshot()
      const before = render(<Inbox snap={s} refresh={refresh} />)
      const snap = { ...s, inbox: [...s.inbox, fu('followup:threads:a', 'Alex: send the box list', 14, '2026-12-01'), fu('followup:threads:b', 'Paul: confirm the butler', null, null)] }
      const html = render(<Inbox snap={snap} refresh={refresh} />)
      const toAnswer = (h: string) => /To answer<\/(?:span|h2)><span class="[^"]*num">(\d+)</.exec(h)?.[1]
      expect(toAnswer(before)).toMatch(/^\d+$/)
      expect(toAnswer(html)).toBe(toAnswer(before))
      const wait = html.slice(html.indexOf('Waiting on others'))
      expect(wait).not.toContain('No follow-up tracked yet.')
      expect(wait.indexOf('send the box list')).toBeLessThan(wait.indexOf('confirm the butler'))
      expect(wait).toContain('14 days late')
      expect(wait).toContain(' d</span>')
      expect(wait).toContain('data-id="followup:threads:a"')
      expect(html).toMatch(/Follow-ups(?:<\/span>)? ?(?:<span class="n num">|<span class="num">)?2/)
    })
  }

  const open = async (w: number, f: Partial<NonNullable<InboxItem['followup']>>) => {
    at(w)
    vi.stubGlobal('location', { search: '?item=followup%3Athreads%3Aa', pathname: '/inbox' })
    const s = await snapshot()
    const row = fu('followup:threads:a', 'Alex: send the box…', 14, '2026-12-01')
    const html = render(<Inbox snap={{ ...s, inbox: [...s.inbox, { ...row, followup: { ...row.followup!, ...f } }] }} refresh={refresh} />)
    vi.unstubAllGlobals()
    return html
  }
  for (const w of [380, 707, 1440]) {
    it(`opens one at ${w}px: who, the whole text, what comes next and the source`, async () => {
      const html = await open(w, { text: 'send the box list for the third car', next: 'order the boxes', settle: true })
      for (const t of ['Waiting on Alex', 'send the box list for the third car', 'order the boxes', 'threads:59', 'the list', '>Settled<']) expect(html).toContain(t)
      if (w > 380) expect(html).toMatch(/irow wait on" data-id="followup:threads:a" aria-pressed="true"/)
    })
  }
  it('offers no Settled on a line that has no box to tick', async () => {
    const html = await open(1440, { settle: false })
    expect(html).toContain('Waiting on Alex')
    expect(html).not.toContain('>Settled<')
    expect(html).toContain('edit or remove the source line')
  })
})
