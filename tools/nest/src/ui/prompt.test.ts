import { describe, expect, it } from 'vitest'
import type { Prompt } from '../data/live'
import { allows, promptLine, promptOptions, promptView } from './prompt'

const base: Prompt = { id: 'p1', tool: 'Bash', detail: 'ls', options: [{ key: 'allow', label: 'Allow once' }, { key: 'deny', label: 'Deny' }] }
const ask: Prompt = {
  id: 'p2', tool: 'AskUserQuestion', detail: '', options: [{ key: 'deny', label: 'Cancel' }],
  questions: [{ header: 'Pick', question: 'Which one?', multiSelect: false, options: [{ label: 'A' }, { label: 'B' }] }],
}

describe('promptView', () => {
  it('shows the question dock for an AskUserQuestion, not its lone Cancel option', () => {
    expect(promptView(ask)).toBe('questions')
  })

  it('shows the option buttons for a permission prompt', () => {
    expect(promptView(base)).toBe('options')
    expect(promptView({ ...base, questions: [] })).toBe('options')
    expect(promptView({ ...base, questions: null })).toBe('options')
  })

  it('sends a work push or MR to approvals', () => {
    expect(promptView({ ...base, work_approval: 'lambda' })).toBe('approval')
  })

  it('offers Allow on a work approval, even one recorded with Deny only (item_462)', () => {
    const old: Prompt = { ...base, work_approval: 'lambda', options: [{ key: 'deny', label: 'Deny' }] }
    expect(promptOptions(old).map((o) => o.key)).toEqual(['allow', 'deny'])
    expect(allows(old)).toBe(true)
    expect(allows(ask)).toBe(false)
    expect(allows({ ...base, options: [{ key: 'deny', label: 'Deny' }] })).toBe(false)
  })

  it('never offers Allow on a work approval too long to show whole', () => {
    const long: Prompt = { ...base, work_approval: 'lambda', truncated: true }
    expect(promptOptions(long).map((o) => o.key)).toEqual(['deny'])
    expect(allows(long)).toBe(false)
  })
})

describe('promptLine', () => {
  it('names the command, first line only, clipped', () => {
    expect(promptLine({ ...base, detail: 'git push origin feat' })).toBe('asks Bash: git push origin feat')
    expect(promptLine({ ...base, detail: 'cat > a <<EOF\nx\nEOF' })).toBe('asks Bash: cat > a <<EOF…')
    expect(promptLine({ ...base, detail: 'x'.repeat(100) }, 10)).toBe(`asks Bash: ${'x'.repeat(10)}…`)
    expect(promptLine(ask)).toBe('asks AskUserQuestion')
    expect(promptLine({ ...base, detail: '' })).toBe('asks Bash')
  })
})
