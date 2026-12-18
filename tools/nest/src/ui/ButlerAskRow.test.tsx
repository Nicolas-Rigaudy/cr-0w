import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ButlerAsk } from '../data/butler'
import type { AskAnswer } from '../data/live'
import { AskDock } from './AskDock'
import { AskRow } from './ButlerRail'

const ts = '2026-12-18T10:00:00Z'
const ask: ButlerAsk = {
  id: 'q1', tool: 'AskUserQuestion', text: 'Which scope? / Which parts?', ts, expires: ts,
  questions: [
    { header: 'Scope', question: 'Which scope?', multiSelect: false, options: [{ label: 'Small', description: 'one file' }, { label: 'Large' }] },
    { header: 'Parts', question: 'Which parts?', multiSelect: true, options: [{ label: 'Core' }, { label: 'Nest' }] },
  ],
}

type DockProps = Parameters<typeof AskDock>[0]

// The AskDock element inside an AskRow, reached through the rendered tree (no DOM in vitest).
const dockOf = (el: ReactElement): ReactElement<DockProps> => {
  const li = el.props as { children: ReactElement<{ children: ReactElement<DockProps> }>[] }
  return li.children[1].props.children
}

describe('butler question ask (item_474)', () => {
  it('renders AskUserQuestion with the option cards Desk and Inbox use, no Allow or Deny', () => {
    const html = renderToStaticMarkup(<ul><AskRow a={ask} answer={async () => {}} /></ul>)
    expect(html).toContain('class="dk pa"')
    expect(html).toContain('ask ask-q')
    expect(html).toContain('Which scope?')
    expect(html).toContain('<b>Small</b>')
    expect(html).toContain('one file')
    expect(html).toContain('Other answer')
    expect(html).toContain('asks again in text')
    expect(html).not.toContain('>Allow<')
    expect(html).not.toContain('{&quot;questions')
  })

  it('sends the answers on Send and a deny on Cancel', () => {
    const calls: [string, boolean, AskAnswer[] | undefined][] = []
    const el = AskRow({ a: ask, answer: async (id, allow, answers) => { calls.push([id, allow, answers]) } }) as ReactElement
    const dock = dockOf(el)
    expect(dock.type).toBe(AskDock)
    dock.props.onSend([[1], [0, 1]])
    dock.props.onCancel()
    expect(calls).toEqual([['q1', true, [[1], [0, 1]]], ['q1', false, undefined]])
  })

  it('keeps Allow and Deny on a permission ask', () => {
    const html = renderToStaticMarkup(<ul><AskRow a={{ id: 'b1', tool: 'Bash', text: 'ls -la', ts, expires: ts }} answer={async () => {}} /></ul>)
    expect(html).toContain('>Allow<')
    expect(html).toContain('>Deny<')
    expect(html).not.toContain('ask-q')
  })
})
