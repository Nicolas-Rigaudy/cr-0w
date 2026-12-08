import { describe, expect, it } from 'vitest'
import { cardsOf, ready } from './askCards'
import { note, noteFor, other, otherText, select, START } from './boardPick'

const choices = [
  { id: '1', label: 'Quiet' },
  { id: '2', label: 'Top bar' },
  { id: '3', label: 'Rail' },
]

describe('board pick (item_392)', () => {
  it('selecting a card marks the pick and sends nothing on its own', () => {
    const s = select(START, '2', false)
    expect(s.picked).toEqual(['2'])
    expect(ready(cardsOf(s, choices, true))).toBe(true)
    expect(Object.keys(s)).not.toContain('due')
  })

  it('swaps the pick in single mode and keeps it on a second click', () => {
    const a = select(START, '1', false)
    expect(select(a, '3', false).picked).toEqual(['3'])
    expect(select(a, '1', false).picked).toEqual(['1'])
  })

  it('toggles in multi mode', () => {
    const a = select(select(START, '1', true), '3', true)
    expect(a.picked).toEqual(['1', '3'])
    expect(select(a, '1', true).picked).toEqual(['3'])
  })

  it('keeps a comment per board and sends it with its pick', () => {
    const s = note(noteFor(noteFor(select(START, '2', false), '2', 'thinner bar'), '1', 'nice spacing'), 'go')
    const c = cardsOf(s, choices, true)
    expect(c.picks).toEqual([{ option: 2, note: 'thinner bar' }])
    // A comment on a board left unpicked joins the general note.
    expect(c.note).toBe('A Quiet: nice spacing; go')
  })

  it('keeps comments when the pick swaps', () => {
    const s = select(noteFor(select(START, '1', false), '1', 'keep'), '2', false)
    expect(s.notes['1']).toBe('keep')
    expect(select(s, '1', false).picked).toEqual(['1'])
  })

  it('is not ready with nothing picked, nor with Other and no text', () => {
    expect(ready(cardsOf(note(START, 'x'), choices, true))).toBe(false)
    const o = other(START, false)
    expect(ready(cardsOf(o, choices, true))).toBe(false)
    expect(ready(cardsOf(otherText(o, 'none fit'), choices, true))).toBe(true)
  })
})
