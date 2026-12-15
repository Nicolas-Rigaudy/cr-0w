import { describe, expect, it } from 'vitest'
import type { LastTool } from '../data/live'
import { actScene, gitSub, seedOf } from './actionScene'
import { gitBeat } from './scenes'
import * as S from './scenes'

describe('actScene', () => {
  it('names the file for reads and edits', () => {
    expect(actScene('Read: /home/user/src/hero/RailHead.tsx')).toMatchObject({ verb: 'read', detail: 'hero/RailHead.tsx', draw: S.read })
    expect(actScene('Edit: /a/b/c.ts')).toMatchObject({ verb: 'edit', detail: 'b/c.ts', draw: S.edit })
  })
  it('sorts Bash by what it does', () => {
    expect(actScene('Bash: Run the test suite')?.verb).toBe('test')
    expect(actScene('Bash: Commit, push, build D1')?.verb).toBe('git')
    expect(actScene('Bash: Find A8 mock script')).toMatchObject({ verb: 'run', detail: 'Find A8 mock script' })
  })
  it('treats prose as thinking and nothing as no row', () => {
    expect(actScene('says: I rebased it')).toMatchObject({ verb: 'think', detail: '' })
    expect(actScene(null)).toBeNull()
  })
})

describe('actScene with last_tool (item_419)', () => {
  const bash = (command: string, result: LastTool['result'] = null, description = ''): LastTool =>
    ({ name: 'Bash', command, description, file: null, pattern: null, at: '2026-12-10T15:00:00Z', result })
  it('sorts Bash by its command first', () => {
    expect(actScene('Bash: Check', bash('npx vitest run src/a.test.ts'))?.verb).toBe('test')
    expect(actScene('Bash: Check', bash('go test ./...'))?.verb).toBe('test')
    expect(actScene('Bash: Ship it', bash('git push origin main'))?.verb).toBe('git')
    expect(actScene('Bash: Look', bash('glab mr view 12'))?.verb).toBe('git')
    expect(actScene('Bash: Make', bash('npm run build'))?.verb).toBe('build')
    expect(actScene('Bash: List', bash('ls -la'))).toMatchObject({ verb: 'run' })
  })
  it('reads the git subcommand and its label', () => {
    expect(gitSub('git -C /x commit -m "fix: a"')).toBe('commit')
    expect(gitSub('cd x && git rebase main')).toBe('rebase')
    expect(gitSub('glab mr create')).toBe('mr')
    expect(gitBeat('commit')).toBe('commit')
    expect(gitBeat('fetch')).toBe('pull')
    expect(gitBeat('switch')).toBe('head')
    expect(gitBeat('diff')).toBe('inspect')
    expect(gitBeat('mr')).toBe('mr')
  })
  it('keeps one draw per call and a new one per new call', () => {
    const t = bash('npx vitest run', { error: false, lines: 3, head: ['ok'], counts: { passed: 4, failed: 1, skipped: 0, first_failed: 'a > b' } })
    const a = actScene('Bash: Run tests', t), b = actScene('Bash: Run tests', { ...t })
    expect(a).toBe(b)
    expect(actScene('Bash: Run tests', { ...t, at: '2026-12-10T15:00:09Z' })?.draw).not.toBe(a?.draw)
    expect(seedOf('a')).not.toBe(seedOf('b'))
  })
  it('falls back to last_action without last_tool, and thinks after prose', () => {
    expect(actScene('Read: /a/b/c.ts', null)).toMatchObject({ verb: 'read', detail: 'b/c.ts', draw: S.read })
    expect(actScene('says: done', bash('git push'))?.verb).toBe('think')
  })
  it('names the file or pattern for reads', () => {
    const r: LastTool = { name: 'Grep', command: null, description: null, file: null, pattern: 'last_tool', at: 'x', result: { error: false, lines: 2, head: ['a:1', 'b:2'], counts: null } }
    expect(actScene('Grep: last_tool', r)).toMatchObject({ verb: 'read', detail: 'last_tool' })
  })
  it('suites come from the test command', () => {
    expect(S.testSuites('npx vitest run src/motion/scenes.test.ts src/a.test.ts')).toEqual(['scenes', 'a'])
    expect(S.testSuites('go test ./internal/api')).toEqual(['api'])
    expect(S.testSuites('go test ./...')).toEqual(['all'])
    expect(S.testSuites('pytest tests/test_crow_runs_last_tool.py')).toEqual(['crow_ru'])
    expect(S.testSuites('npm test')).toEqual(['unit'])
  })
})
