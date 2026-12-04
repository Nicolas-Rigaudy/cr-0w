import { describe, expect, it } from 'vitest'
import type { GateChoice } from '../data/types'
import { askBody } from './answer'
import { cardsOf, EMPTY, ready, reviewRows, summaryOf, toggle, toggleOther, type CardState } from './askCards'

const choices: GateChoice[] = [
  { id: '1', label: 'Stale worktrees' },
  { id: '2', label: 'Expiring logins' },
  { id: '3', label: 'Disk space' },
]

describe('ask cards (item_349, option A)', () => {
  it('starts with nothing picked, the recommended option included', () => {
    const c = cardsOf(EMPTY, choices)
    expect(c).toEqual({ picks: [], other: '', note: '' })
    expect(ready(c)).toBe(false)
  })

  it('picks several cards on a multi ask, in option order', () => {
    let s = toggle(EMPTY, '3', true)
    s = toggle(s, '1', true)
    expect(cardsOf(s, choices).picks).toEqual([{ option: 1 }, { option: 3 }])
    expect(ready(cardsOf(s, choices))).toBe(true)
  })

  it('a single pick replaces the last one and Other', () => {
    let s = toggleOther(EMPTY, false)
    s = toggle(s, '1', false)
    s = toggle(s, '2', false)
    expect(s.picked).toEqual(['2'])
    expect(s.other).toBe(false)
    s = toggleOther(s, false)
    expect(s.picked).toEqual([])
    expect(s.other).toBe(true)
  })

  it('keeps a note across unpick and pick, and sends it trimmed', () => {
    let s: CardState = { ...toggle(EMPTY, '1', true), notes: { 1: '  30 days,\n not 14 ' } }
    s = toggle(s, '1', true)
    expect(cardsOf(s, choices).picks).toEqual([])
    s = toggle(s, '1', true)
    expect(cardsOf(s, choices).picks).toEqual([{ option: 1, note: '30 days, not 14' }])
  })

  it('sends Other only when ticked, and the general note', () => {
    const s: CardState = { ...EMPTY, otherText: 'Backups', note: ' soon ' }
    expect(cardsOf(s, choices)).toEqual({ picks: [], other: '', note: 'soon' })
    const c = cardsOf({ ...s, other: true }, choices)
    expect(c.other).toBe('Backups')
    expect(ready(c)).toBe(true)
    expect(ready(cardsOf({ ...EMPTY, other: true }, choices))).toBe(false)
  })

  it('sums up the footer line', () => {
    const s: CardState = { picked: ['1', '2', '3'], notes: { 1: 'a', 3: 'b' }, other: true, otherText: 'x', note: 'n' }
    expect(summaryOf(cardsOf(s, choices))).toEqual(['4 picked', '2 notes', 'general note'])
    expect(summaryOf(cardsOf(toggle(EMPTY, '2', true), choices))).toEqual(['1 picked'])
  })

  it('lists the review rows: picks with notes, Other, general note', () => {
    const s: CardState = { picked: ['2', '1'], notes: { 2: 'darker' }, other: true, otherText: 'Grey', note: 'soon' }
    expect(reviewRows(cardsOf(s, choices), choices)).toEqual([
      ['1 Stale worktrees', 'no note'],
      ['2 Expiring logins', 'note: darker'],
      ['Other', 'Grey'],
      ['General note', 'soon'],
    ])
  })
})

describe('askBody: a typed note is kept when an option is picked', () => {
  it('sends the option alone without a note', () => {
    expect(askBody('2', '')).toBe('2')
    expect(askBody('2', '   ')).toBe('2')
  })
  it('sends the pick and the note as cards', () => {
    expect(askBody('2', ' darker please ')).toEqual({ picks: [{ option: 2 }], other: '', note: 'darker please' })
  })
  it('sends the words alone with no pick', () => {
    expect(askBody(undefined, 'neither')).toBe('neither')
  })
})

describe('ask boards keep a note on an unpicked board (item_350)', () => {
  it('joins it to the general note with its letter and label', () => {
    let s = toggle(EMPTY, '2', false)
    s = { ...s, notes: { '1': 'too quiet', '2': 'bar thinner' }, note: 'ship this week' }
    const c = cardsOf(s, choices, true)
    expect(c.picks).toEqual([{ option: 2, note: 'bar thinner' }])
    expect(c.note).toBe(`A ${choices[0].label}: too quiet; ship this week`)
    expect(cardsOf(s, choices).note).toBe('ship this week')
  })
})
