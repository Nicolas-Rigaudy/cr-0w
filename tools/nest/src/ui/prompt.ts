import type { Prompt } from '../data/live'

// How a waiting session's prompt renders: the question dock, a work approval (Allow on the
// exact text, item_462), or option buttons.
export function promptView(p: Prompt): 'questions' | 'approval' | 'options' {
  if (p.questions?.length) return 'questions'
  return p.work_approval ? 'approval' : 'options'
}

// The buttons of a permission prompt. A work approval always offers Allow and Deny: a prompt
// recorded before item_462 lists Deny only. A command too long to show whole offers Deny only.
export function promptOptions(p: Prompt): Prompt['options'] {
  if (promptView(p) !== 'approval') return p.options
  if (p.truncated) return [{ key: 'deny', label: 'Deny' }]
  return [{ key: 'allow', label: 'Allow once' }, { key: 'deny', label: 'Deny' }]
}

// Whether the prompt takes Allow from Nest.
export const allows = (p: Prompt) => promptView(p) !== 'questions' && promptOptions(p).some((o) => o.key === 'allow')

// The text a Needs you row shows for a waiting prompt: the tool and the first line of its command.
export function promptLine(p: Prompt, max = 80): string {
  if (p.questions?.length) return `asks ${p.tool}`
  const line = p.detail.split('\n', 1)[0].trim()
  if (!line) return `asks ${p.tool}`
  const more = line.length > max || p.detail.trim().includes('\n')
  return `asks ${p.tool}: ${line.slice(0, max)}${more ? '…' : ''}`
}
