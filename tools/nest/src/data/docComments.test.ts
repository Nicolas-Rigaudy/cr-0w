import { describe, expect, it } from 'vitest'
import { blocksOf, composeAnswer, docVerbs, isHeading, quoteOf, type DocComment } from './docComments'
import type { InboxItem } from './types'

const MD = `# Title

First paragraph
on two lines.

- one
- two

\`\`\`
code

still code
\`\`\`
## Next
Last.`

describe('blocksOf (item_351)', () => {
  it('splits on blank lines, keeps fences whole, puts headings alone', () => {
    const b = blocksOf(MD)
    expect(b).toEqual(['# Title', 'First paragraph\non two lines.', '- one\n- two', '```\ncode\n\nstill code\n```', '## Next', 'Last.'])
    expect(b.filter(isHeading)).toHaveLength(2)
  })
})

describe('quoteOf', () => {
  it('drops Markdown marks and cuts long text', () => {
    expect(quoteOf('- **Bold** and [a link](x) and `code`')).toBe('Bold and a link and code')
    expect(quoteOf('word '.repeat(40), 20)).toBe('word word word word…')
    expect(quoteOf('| a | b |\n|---|---|\n| 1 | 2 |')).toBe('a b 1 2')
  })
})

const c = (x: Partial<DocComment>): DocComment => ({ id: 1, doc: 'report.md', quote: '', text: '', at: '10:00', ...x })

describe('composeAnswer', () => {
  it('numbers comments in reading order with their quote, then the note', () => {
    const cs = [c({ id: 2, block: 8, quote: 'Run the tests', text: 'Add the cancelled case.' }), c({ id: 1, block: 4, quote: 'Nothing changes', text: 'Keep it on the phone.' })]
    expect(composeAnswer('Changes requested.', cs, ['report.md'], ' thanks ')).toBe(
      'Changes requested.\n1. "Nothing changes": Keep it on the phone.\n2. "Run the tests": Add the cancelled case.\nNote: thanks')
  })
  it('names the doc when comments span files, pages by number', () => {
    const cs = [c({ id: 1, doc: 'spec.pdf', page: 2, text: 'Amber reads as failed.' }), c({ id: 2, block: 1, quote: 'Intro', text: 'Shorter.' })]
    expect(composeAnswer('Changes requested.', cs, ['report.md', 'spec.pdf'], '')).toBe(
      'Changes requested.\n1. report.md "Intro": Shorter.\n2. spec.pdf page 2: Amber reads as failed.')
  })
})

describe('docVerbs', () => {
  const row = (source: InboxItem['source'], verbs: InboxItem['verbs']) => ({ source, verbs }) as InboxItem
  it('maps each action to the row gate verbs', () => {
    expect(docVerbs(row('report', ['ok', 'msg', 'abandon']))).toEqual({ approve: 'ok', change: 'msg', reject: 'abandon' })
    expect(docVerbs(row('report', ['approve', 'change', 'msg']))).toEqual({ approve: 'approve', change: 'change', reject: undefined })
    expect(docVerbs(row('ask', ['answer']))).toEqual({ approve: 'answer', change: 'answer', reject: 'answer' })
  })
})
