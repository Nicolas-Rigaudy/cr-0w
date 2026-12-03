import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { partialText } from '../data/conversation'
import { Msg } from './ButlerRail'
import { Reply } from './Reply'

const text = '**Where Desk action results go**\n\n1. Inbox for asks\n2. The `crow report` line for runs\n\n## Next\nTwo paragraphs here.\n\n```\ncrow runs\n```'

describe('shared Reply (item_287)', () => {
  it('renders bold, list rows, code, heading and a code block', () => {
    const html = renderToStaticMarkup(<Reply text={text} />)
    expect(html).toContain('<p><b>Where Desk action results go</b></p>')
    expect(html).toContain('<div class="li"><b>1.</b><span>Inbox for asks</span></div>')
    expect(html).toContain('<span>The <code>crow report</code> line for runs</span>')
    expect(html).toContain('<p class="h">Next</p>')
    expect(html).toContain('<pre>crow runs</pre>')
    expect(html).not.toContain('**')
  })

  it('renders a butler reply with the same structure, owner text stays plain', () => {
    const cr = renderToStaticMarkup(<Msg m={{ seq: 60, ts: '2026-11-25T13:17:36Z', role: 'crow', text }} />)
    expect(cr).toContain('<div class="rl-bub">' + renderToStaticMarkup(<Reply text={text} />) + '</div>')
    expect(cr).toContain('>cr-0w</b>')
    const you = renderToStaticMarkup(<Msg m={{ seq: 61, ts: '2026-11-25T13:18:00Z', role: 'you', text: '**not bold**' }} />)
    expect(you).toContain('<div class="rl-bub"><p>**not bold**</p></div>')
  })

  it('renders a table in a scroll box with inline marks and alignment (item_341)', () => {
    const html = renderToStaticMarkup(<Reply text={'| A | B |\n|---|--:|\n| **x** | `y` |'} />)
    expect(html).toContain('<div class="tbl"><table><thead><tr><th>A</th><th style="text-align:right">B</th></tr></thead>')
    expect(html).toContain('<td><b>x</b></td><td style="text-align:right"><code>y</code></td>')
  })

  it('hides an opener whose closer has not streamed in yet', () => {
    expect(partialText('Done. **Where Desk')).toBe('Done. Where Desk')
    expect(partialText('Run `crow rep')).toBe('Run crow rep')
    expect(partialText('**a** and **b')).toBe('**a** and b')
    expect(partialText('**a**\n\n1. ok')).toBe('**a**\n\n1. ok')
    expect(partialText('```\nx **')).toBe('```\nx **')
  })
})
