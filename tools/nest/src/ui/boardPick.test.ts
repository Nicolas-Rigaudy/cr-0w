import { describe, expect, it } from 'vitest'
import { hold, isDue, left, note, other, otherText, select, START, undo, WINDOW } from './boardPick'

describe('board pick window', () => {
  it('arms on select and sends after the window', () => {
    const s = select(START, '2', false, 1000)
    expect(s.cards.picked).toEqual(['2'])
    expect(s.due).toBe(1000 + WINDOW)
    expect(isDue(s, 1000 + WINDOW - 1)).toBe(false)
    expect(isDue(s, 1000 + WINDOW)).toBe(true)
    expect(left(s, 1000 + WINDOW / 2)).toBeCloseTo(0.5)
  })

  it('swaps the pick and restarts the window', () => {
    const a = select(START, '1', false, 0)
    const b = select(a, '3', false, 2000)
    expect(b.cards.picked).toEqual(['3'])
    expect(b.due).toBe(2000 + WINDOW)
  })

  it('keeps the pick on a second click of the same board', () => {
    const a = select(START, '2', false, 0)
    expect(select(a, '2', false, 500).cards.picked).toEqual(['2'])
  })

  it('undo clears the pick, keeps the note and disarms', () => {
    const a = note(select(START, '2', false, 0), 'tighter')
    const u = undo(a)
    expect(u.cards.picked).toEqual([])
    expect(u.cards.note).toBe('tighter')
    expect(u.due).toBeUndefined()
    expect(isDue(u, 99999)).toBe(false)
  })

  it('holds while the note has focus and restarts on blur', () => {
    const a = hold(select(START, '1', false, 0), true, 100)
    expect(isDue(a, 10000)).toBe(false)
    const b = hold(a, false, 5000)
    expect(b.due).toBe(5000 + WINDOW)
    expect(isDue(b, 5000 + WINDOW)).toBe(true)
  })

  it('a note alone does not arm', () => {
    const a = note(START, 'x')
    expect(a.due).toBeUndefined()
    expect(hold(a, false, 10).due).toBeUndefined()
  })

  it('Other arms only once it has text', () => {
    const a = other(START, false, 0)
    expect(a.due).toBeUndefined()
    const b = otherText(a, 'none fit', 100)
    expect(b.due).toBe(100 + WINDOW)
  })
})
