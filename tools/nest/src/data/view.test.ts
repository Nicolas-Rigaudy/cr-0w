import { describe, expect, it } from 'vitest'
import { setPicked, viewOf } from './view'

describe('viewOf', () => {
  it('names the tab, and the picked item only on its own tab', () => {
    setPicked('mrs', 'MR !251 in api (mine): role matrix')
    expect(viewOf('/mrs')).toBe('mrs, picked: MR !251 in api (mine): role matrix')
    expect(viewOf('/desk')).toBe('desk')
    expect(viewOf('/')).toBe('home')
  })
  it('a screen with nothing picked clears only its own label', () => {
    setPicked('mrs', 'MR !251')
    setPicked('desk', null)
    expect(viewOf('/mrs')).toBe('mrs, picked: MR !251')
    setPicked('mrs', null)
    expect(viewOf('/mrs')).toBe('mrs')
  })
})
