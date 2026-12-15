import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fixtureSource } from '../data/fixtures'
import type { GateQuestion } from '../data/types'
import { PlanQuestions } from '../screens/Inbox'
import { writeDraft } from './draft'
import { pointOf, usePlanAnswers, type PlanAnswers } from './planAnswers'

// item_423: every question of a plan version, answered in place, one point per question.
const QS: GateQuestion[] = [
  { id: 'q1', text: 'Keep the filter in the URL?', blocking: true, recommended: 'url',
    choices: [{ id: 'url', label: 'In the URL' }, { id: 'local', label: 'In local storage' }] },
  { id: 'q2', text: 'Which filter opens first?', blocking: false, recommended: 'state',
    choices: [{ id: 'state', label: 'State' }, { id: 'project', label: 'Project' }] },
  { id: 'q3', text: 'Anything to leave out of v1?', blocking: true },
]

const probe = (row: string, qs: GateQuestion[]) => {
  const box: { p?: PlanAnswers } = {}
  function P() { box.p = usePlanAnswers(row, qs); return null }
  renderToStaticMarkup(<P />)
  return box.p!
}

describe('plan answers (item_423)', () => {
  it('writes one point per question: the choice with its label, else the words', () => {
    expect(pointOf(QS[0], 'local')).toBe('q1: local (In local storage)')
    expect(pointOf(QS[2], '  drop the\nsource filter ')).toBe('q3: drop the source filter')
    expect(pointOf(QS[2], '  ')).toBe('')
  })

  it('starts on the recommended choices and keeps a blocking free-text question open', () => {
    const p = probe('r-a', QS)
    expect(p.words).toEqual(['q1: url (In the URL)', 'q2: state (State)'])
    expect(p.open).toEqual(['q3'])
  })

  it('reads each answer from its draft, so typed text survives navigation', () => {
    writeDraft('answer.r-b.q2', 'project')
    writeDraft('answer.r-b.q3', 'the source filter')
    const p = probe('r-b', QS)
    expect(p.words).toEqual(['q1: url (In the URL)', 'q2: project (Project)', 'q3: the source filter'])
    expect(p.open).toEqual([])
  })

  it('renders every question with its choices and a field for the free one', () => {
    function R() {
      const plan = usePlanAnswers('r-c', QS)
      return <PlanQuestions i={{ plan, a: { busy: false } } as unknown as Parameters<typeof PlanQuestions>[0]['i']} />
    }
    const html = renderToStaticMarkup(<R />)
    expect(html).toContain('Questions <span class="num">3</span>')
    for (const t of ['Keep the filter in the URL?', 'Which filter opens first?', 'Anything to leave out of v1?']) expect(html).toContain(t)
    expect(html).toContain('aria-label="Options for q1"')
    expect(html).toContain('aria-label="Options for q2"')
    expect(html).toContain('aria-label="Answer to q3"')
    expect(html.match(/aria-checked="true"/g)).toHaveLength(2)
  })

  it('reads three questions for the fixture plan and sends their words with the verb', async () => {
    const src = fixtureSource()
    expect((await src.questions!('20261109-build-inbox-filters', 1)).map((q) => q.id)).toEqual(['q1', 'q2', 'q3'])
    await src.actions.missionAnswer('20261109-build-inbox-filters', '20261109-build-inbox-filters/v1', 'go', 'note', 1, ['q1: url (In the URL)'])
    expect((globalThis as { nestLastAnswer?: { words?: string[] } }).nestLastAnswer?.words).toEqual(['q1: url (In the URL)'])
  })
})
