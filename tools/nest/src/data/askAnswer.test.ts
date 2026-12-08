import { describe, expect, it } from 'vitest'
import { gateAnswerOf } from './askAnswer'

describe('gateAnswerOf', () => {
  it('maps option numbers to choice ids', () => {
    expect(gateAnswerOf({ answered: '2026-12-08T13:21:00+01:00', answer: { picks: [2], pick_notes: [''], note: 'go', surface: 'nest' }, delivery: { state: 'sent' } }))
      .toEqual({ picks: ['2'], notes: [''], other: undefined, note: 'go', at: '2026-12-08T13:21:00+01:00', surface: 'nest', delivery: 'sent' })
  })
  it('is undefined for an open ask', () => {
    expect(gateAnswerOf({ answer: null })).toBeUndefined()
    expect(gateAnswerOf(undefined)).toBeUndefined()
  })
})
