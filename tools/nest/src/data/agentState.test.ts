import { describe, expect, it } from 'vitest'
import { agentNeeds, agentSaid, type Agent } from './live'

const a = (state: string, extra: Partial<Agent> = {}): Agent => ({ kind: 'session', pid: 1, account: 'main', project: 'p', cwd: '/', state, ...extra })

// cdx hook states (item_335): failed asks the owner, limit shows its reset clock, done does not ask.
describe('agent state from cdx', () => {
  it('needs the owner on waiting, setup and failed only', () => {
    expect(['waiting', 'setup', 'failed', 'working', 'done', 'limit', 'idle'].map((s) => agentNeeds(a(s))))
      .toEqual([true, true, true, false, false, false, false])
  })
  it('reads a finished turn left at the prompt as idle, an open approval as an ask', () => {
    expect(agentNeeds(a('waiting', { state_reason: 'idle_prompt' }))).toBe(false)
    expect(agentSaid(a('waiting', { state_reason: 'idle_prompt' }))).toBe('idle')
    expect(agentNeeds(a('waiting', { state_reason: 'permission (Bash)' }))).toBe(true)
  })
  it('says the reason and the reset time', () => {
    expect(agentSaid(a('failed', { state_reason: 'server_error' }))).toBe('failed: server_error')
    const back = new Date(2026, 11, 8, 7, 0).getTime() / 1000
    expect(agentSaid(a('limit', { reset_at: back }))).toBe('paused, back 07:00')
    expect(agentSaid(a('limit'))).toBe('paused on limit')
    expect(agentSaid(a('done'))).toBe('done')
    expect(agentSaid(a('waiting'))).toBe('waits')
  })
})
