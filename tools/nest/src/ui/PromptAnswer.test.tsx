import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Agent, Prompt } from '../data/live'
import { PromptAnswer } from './PromptAnswer'

const prompt: Prompt = { id: 'p1', tool: 'Bash', detail: 'ls', options: [{ key: 'deny', label: 'Deny' }] }
const html = (p: Prompt) => renderToStaticMarkup(
  <PromptAnswer a={{ prompt: p } as unknown as Agent} who="Session" busy={false} onAnswer={() => {}} onAsk={() => {}} />,
)

describe('PromptAnswer agent origin', () => {
  it('names the agent that asked, with deny only', () => {
    const out = html({ ...prompt, agent_origin: 'crow' })
    expect(out).toContain('asked by agent [crow]')
    expect(out).not.toContain('Allow once')
  })

  it('keeps Allow once on an agent-asked prompt the owner may allow', () => {
    const out = html({ ...prompt, agent_origin: 'crow', options: [{ key: 'allow', label: 'Allow once' }, { key: 'deny', label: 'Deny' }] })
    expect(out).toContain('asked by agent [crow], not by you.')
    expect(out).toContain('Allow once')
  })

  it('renders as before without an origin', () => {
    expect(html(prompt)).not.toContain('asked by agent')
  })
})
