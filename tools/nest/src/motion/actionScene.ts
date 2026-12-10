// A8 (Desk chat): an agent's last tool call as the live fold row's verb, detail and scene.
// item_419: with crow-runs last_tool the scene draws that call (file, pattern, command, result)
// and a seed from the call varies it; without it, last_action ("Tool: detail") picks a stock scene.
import type { LastTool } from '../data/live'
import type { Draw } from './loop'
import * as S from './scenes'

export type ActScene = { verb: string; detail: string; draw: Draw }

// The last two path segments: enough to name the file, short enough for one line.
const shortPath = (p: string) => p.split('/').filter(Boolean).slice(-2).join('/')

// A stable 0..1 seed from a string (FNV-1a).
export function seedOf(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0) / 4294967296
}

const TESTS = /\b(vitest|pytest|jest|go test|cargo test|npm (run )?test|pnpm (run )?test|yarn test|unittest)\b|test_\w+\.py/
const GIT = /(^|[;&|]\s*|\s)(git|glab|gh)\s/
const BUILD = /\b(build|install|compile|bundle|tsc|make)\b/

export function gitSub(cmd: string): string {
  const m = /\bgit\s+(?:-C\s+\S+\s+)?([\w-]+)/.exec(cmd)
  if (m) return m[1]
  const f = /\b(glab|gh)\s+([\w-]+)/.exec(cmd)
  return f ? f[2] : ''
}
function gitLabel(sub: string, cmd: string): string {
  if (sub === 'commit') return /-m\s+(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(cmd)?.slice(1).find(Boolean) ?? 'commit'
  if (sub === 'push' || sub === 'checkout' || sub === 'switch' || sub === 'rebase' || sub === 'merge') {
    const args = cmd.split(/\s*(?:&&|;|\|)\s*/).find(x => new RegExp(`\\b${sub}\\b`).test(x))?.split(/\s+/) ?? []
    const rest = args.slice(args.indexOf(sub) + 1).filter(a => !a.startsWith('-'))
    return rest.length ? rest[rest.length - 1] : sub
  }
  return sub
}

const cache = new Map<string, ActScene>()
const memo = (key: string, make: () => ActScene): ActScene => {
  const hit = cache.get(key)
  if (hit) return hit
  const v = make()
  if (cache.size >= 32) cache.delete(cache.keys().next().value!)
  cache.set(key, v)
  return v
}

function fromTool(tool: LastTool, action: string): ActScene | null {
  const r = tool.result ?? null, pending = !r, error = !!r?.error
  const seed = seedOf([tool.name, tool.command, tool.file, tool.pattern, tool.at].join('|'))
  switch (tool.name) {
    case 'Read': case 'Grep': case 'Glob': case 'LS': {
      const title = tool.pattern ?? tool.file ?? ''
      const grep = tool.name !== 'Read'
      return { verb: 'read', detail: tool.file && !tool.pattern ? shortPath(tool.file) : title,
        draw: S.readScene({ title: tool.file && !tool.pattern ? shortPath(tool.file) : title, hits: grep ? r?.head : undefined, count: r?.lines ?? null, grep, seed, error }) }
    }
    case 'Edit': case 'Write': case 'MultiEdit': case 'NotebookEdit': {
      const f = tool.file ? shortPath(tool.file) : ''
      return { verb: 'edit', detail: f, draw: S.editScene({ file: f || undefined, seed, error }) }
    }
    case 'Bash': {
      const cmd = tool.command ?? '', d = (tool.description ?? '').toLowerCase()
      const detail = tool.description || cmd.split('\n')[0]
      if (TESTS.test(cmd) || (!cmd && /\btests?\b/.test(d))) {
        const c = r?.counts
        return { verb: 'test', detail, draw: S.testsScene({
          total: c ? c.passed + c.failed + c.skipped : undefined, passed: c?.passed, failed: c?.failed, skipped: c?.skipped,
          failName: c?.first_failed, suites: S.testSuites(cmd), seed, pending, error }) }
      }
      if (GIT.test(' ' + cmd)) {
        const sub = gitSub(cmd)
        return { verb: 'git', detail, draw: S.gitScene({ sub, label: gitLabel(sub, cmd), seed, error }) }
      }
      if (BUILD.test(cmd)) {
        const target = /(?:-o\s+|--outDir\s+)(\S+)/.exec(cmd)?.[1]
        return { verb: 'build', detail, draw: S.buildScene({ command: cmd, label: target ? shortPath(target) : undefined, seed, error }) }
      }
      return { verb: 'run', detail, draw: S.terminalScene({ command: cmd || detail, lines: r?.head, error, pending, seed }) }
    }
    default: return fallback(action)
  }
}

function fallback(action: string): ActScene {
  const m = /^([A-Za-z_]+):\s*(.*)$/s.exec(action.trim())
  if (!m) return { verb: 'think', detail: '', draw: S.thinkScene({ seed: seedOf(action) }) }
  const [, tool, rest] = m
  const line = rest.split('\n')[0]
  switch (tool) {
    case 'says': return { verb: 'think', detail: '', draw: S.thinkScene({ seed: seedOf(action) }) }
    case 'Read': case 'Grep': case 'Glob': case 'LS': return { verb: 'read', detail: shortPath(line), draw: S.read }
    case 'Edit': case 'Write': case 'MultiEdit': case 'NotebookEdit': return { verb: 'edit', detail: shortPath(line), draw: S.edit }
    case 'WebSearch': case 'WebFetch': return { verb: 'web', detail: line, draw: S.web }
    case 'Agent': case 'Task': return { verb: 'squad', detail: line, draw: S.squad }
    case 'Bash': {
      const d = line.toLowerCase()
      if (/\btests?\b|vitest|pytest|jest/.test(d)) return { verb: 'test', detail: line, draw: S.tests }
      if (/\b(git|glab|gh|commit|push|rebase|merge|pipeline|mr|pr)\b/.test(d)) return { verb: 'git', detail: line, draw: S.git }
      if (/\b(build|install|compile|bundle)\b/.test(d)) return { verb: 'build', detail: line, draw: S.build }
      return { verb: 'run', detail: line, draw: S.terminal }
    }
    default: return { verb: tool.toLowerCase(), detail: line, draw: S.think }
  }
}

// Same call in, same object out: the canvas keeps its draw function while the call lasts.
export function actScene(action: string | null | undefined, tool?: LastTool | null): ActScene | null {
  if (!action && !tool) return null
  const a = action ?? ''
  // Prose after the call: the agent thinks now, the call is behind it.
  const live = tool && !/^says:/.test(a.trim()) ? tool : null
  return memo(JSON.stringify([a, live]), () => (live ? fromTool(live, a) ?? fallback(a) : fallback(a)))
}
