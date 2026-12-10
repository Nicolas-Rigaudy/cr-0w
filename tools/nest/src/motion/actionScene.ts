// A8 (Desk chat): an agent's last_action ("Tool: detail") as the live fold row's verb, detail and scene.
import type { Draw } from './loop'
import * as S from './scenes'

export type ActScene = { verb: string; detail: string; draw: Draw }

// The last two path segments: enough to name the file, short enough for one line.
const shortPath = (p: string) => p.split('/').filter(Boolean).slice(-2).join('/')

export function actScene(action: string | null | undefined): ActScene | null {
  if (!action) return null
  const m = /^([A-Za-z_]+):\s*(.*)$/s.exec(action.trim())
  if (!m) return { verb: 'think', detail: '', draw: S.think }
  const [, tool, rest] = m
  const line = rest.split('\n')[0]
  switch (tool) {
    case 'says': return { verb: 'think', detail: '', draw: S.think }
    case 'Read': case 'Grep': case 'Glob': case 'LS': return { verb: 'read', detail: shortPath(line), draw: S.read }
    case 'Edit': case 'Write': case 'MultiEdit': case 'NotebookEdit': return { verb: 'edit', detail: shortPath(line), draw: S.edit }
    case 'WebSearch': case 'WebFetch': return { verb: 'web', detail: line, draw: S.web }
    case 'Agent': case 'Task': return { verb: 'squad', detail: line, draw: S.squad }
    case 'Bash': {
      const d = line.toLowerCase()
      if (/\btests?\b|vitest|pytest|jest/.test(d)) return { verb: 'test', detail: line, draw: S.tests }
      if (/\b(git|glab|gh|commit|push|rebase|merge|pipeline|mr|pr)\b/.test(d)) return { verb: 'git', detail: line, draw: S.git }
      if (/\b(build|install|compile|bundle)\b/.test(d)) return { verb: 'build', detail: line, draw: S.build }
      return { verb: 'run', detail: line, draw: S.read }
    }
    default: return { verb: tool.toLowerCase(), detail: line, draw: S.think }
  }
}
