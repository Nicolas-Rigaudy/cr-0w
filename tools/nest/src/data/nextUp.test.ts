import { describe, expect, it } from 'vitest'
import { orderOf, shownRow, strayClick } from './nextUp'

const rows = (...k: string[]) => k.map((key) => ({ key }))

describe('the row shown after an answer', () => {
  it('moves to the next row, not back to the first', () => {
    const order = orderOf([], rows('a', 'b', 'c', 'd'), 'b')
    expect(shownRow(rows('a', 'c', 'd'), order, 'b')?.key).toBe('c')
  })
  it('keeps walking down when the next ones are answered too', () => {
    const order = orderOf([], rows('a', 'b', 'c', 'd'), 'b')
    const later = orderOf(order, rows('a', 'd'), 'b')
    expect(shownRow(rows('a', 'd'), later, 'b')?.key).toBe('d')
  })
  it('goes back to the first one left after the last row, and to none when all are answered', () => {
    const order = orderOf([], rows('a', 'b', 'c'), 'c')
    expect(shownRow(rows('a', 'b'), order, 'c')?.key).toBe('a')
    expect(shownRow([], order, 'c')).toBeUndefined()
  })
  it('returns to a row whose answer was refused', () => {
    const order = orderOf(['a', 'b', 'c'], rows('a', 'c'), 'b')
    expect(shownRow(rows('a', 'b', 'c'), order, 'b')?.key).toBe('b')
  })
  it('stays inside the filter', () => {
    const order = orderOf([], rows('a', 'b', 'c', 'd'), 'b')
    expect(shownRow(rows('a', 'd'), order, 'b')?.key).toBe('d')
  })
})

describe('strayClick', () => {
  it('drops only the second click after the row left', () => {
    expect(strayClick(2, 'a', rows('b'))).toBe(true)
    expect(strayClick(1, 'a', rows('b'))).toBe(false)
    // Two quick clicks on the pager: the row is still there.
    expect(strayClick(2, 'a', rows('a', 'b'))).toBe(false)
  })
})
