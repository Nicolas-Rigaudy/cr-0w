import { describe, expect, it } from 'vitest'
import { BURST_MS, burstRate } from './RailHead'

describe('rail head burst (motion D, item_249)', () => {
  it('the ambient clock is still outside a burst and eases in and out of it', () => {
    expect(burstRate(-0.1)).toBe(0)
    expect(burstRate(0)).toBe(0)
    expect(burstRate(1)).toBe(0)
    expect(burstRate(0.5)).toBe(1)
    expect(burstRate(0.05)).toBeGreaterThan(0)
    expect(burstRate(0.05)).toBeLessThan(burstRate(0.15))
    // About 1.6 s of ambient motion per 2 s burst.
    let amb = 0
    for (let t = 0; t < BURST_MS; t += 16) amb += 16 * burstRate(t / BURST_MS)
    expect(amb).toBeGreaterThan(1400)
    expect(amb).toBeLessThan(BURST_MS)
  })
})
