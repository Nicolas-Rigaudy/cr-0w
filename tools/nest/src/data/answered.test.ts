import { beforeEach, describe, expect, it } from 'vitest'
import { keptAnswered, promptOf, resetAnswered, shownPrompt, markAnswered } from './answered'

const p1 = { id: 'p1' }
const p2 = { id: 'p2' }

describe('answered prompt', () => {
  beforeEach(resetAnswered)

  it('shows a prompt nobody answered', () => {
    expect(shownPrompt(p1, '')).toBe(p1)
    expect(promptOf({ pid: 7, prompt: p1 })).toBe(p1)
  })

  it('hides the answered prompt when a stale refresh returns it', () => {
    markAnswered(7, 'p1')
    expect(promptOf({ pid: 7, prompt: p1 })).toBeUndefined()
    expect(promptOf({ pid: 7, prompt: p1 })).toBeUndefined()
    expect(promptOf({ pid: 8, prompt: p1 })).toBe(p1)
  })

  it('shows the next prompt and forgets the answer', () => {
    markAnswered(7, 'p1')
    expect(promptOf({ pid: 7, prompt: p2 })).toBe(p2)
    expect(promptOf({ pid: 7, prompt: p1 })).toBe(p1)
  })

  it('forgets the answer once the prompt is gone', () => {
    expect(keptAnswered(null, 'p1')).toBe('')
    markAnswered(7, 'p1')
    expect(promptOf({ pid: 7, prompt: null })).toBeUndefined()
    expect(promptOf({ pid: 7, prompt: p1 })).toBe(p1)
  })
})
