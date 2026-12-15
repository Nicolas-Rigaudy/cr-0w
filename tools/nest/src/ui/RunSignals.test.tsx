import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RunSignals } from './RunSignals'

// item_457: a run signal shows on its run with the full text, the run label and a report link.
describe('RunSignals', () => {
  const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ')
  it('renders the full text, the label and the report link', () => {
    const html = renderToStaticMarkup(
      <RunSignals
        label="item-457 build"
        report="/ops?run=r1"
        signals={[
          { run: 'r1', index: 1, level: 'question', text: long, at: '', open: true },
          { run: 'r1', index: 2, level: 'warning', text: 'old', at: '', open: false },
        ]}
      />,
    )
    expect(html).toContain(long)
    expect(html).toContain('Signals · item-457 build')
    expect(html).toContain('href="/ops?run=r1"')
    expect(html).toContain('QUES')
    expect(html).toContain('run-signal closed')
  })
  it('renders nothing without signals', () => {
    expect(renderToStaticMarkup(<RunSignals label="x" />)).toBe('')
  })
})
