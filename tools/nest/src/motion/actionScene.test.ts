import { describe, expect, it } from 'vitest'
import { actScene } from './actionScene'
import * as S from './scenes'

describe('actScene', () => {
  it('names the file for reads and edits', () => {
    expect(actScene('Read: /home/x/src/hero/RailHead.tsx')).toMatchObject({ verb: 'read', detail: 'hero/RailHead.tsx', draw: S.read })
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
