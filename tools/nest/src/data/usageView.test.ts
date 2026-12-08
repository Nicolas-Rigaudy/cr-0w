import { describe, expect, it } from 'vitest'
import { resetAt, resetText } from './usageView'

describe('resetAt', () => {
  const now = new Date(2026, 11, 8, 10, 0)
  it('reads the cdx reset string in local time, this year', () => {
    expect(resetAt('Dec 8 10:50', now)).toEqual(new Date(2026, 11, 8, 10, 50))
  })
  it('rolls a January reset seen in December into next year', () => {
    expect(resetAt('Jan 2 07:00', now)).toEqual(new Date(2027, 0, 2, 7, 0))
  })
  it('still reads ISO', () => {
    expect(resetAt('2026-12-08T10:50:00Z', now)?.toISOString()).toBe('2026-12-08T10:50:00.000Z')
  })
  it('gives null instead of an invalid date', () => {
    expect(resetAt('soon', now)).toBeNull()
    expect(resetAt(null, now)).toBeNull()
    expect(resetText('soon', () => 'x')).toBe('–')
  })
})
