import { describe, expect, it } from 'vitest'
import { sessionRitual } from './missionSheets'

describe('Wrap and Clear sheets on a live session', () => {
  const base = { name: 'demo', where: 'demo (work)', target: [['pid', '42']] as Array<[string, string]>, run: async () => {} }

  it('Wrap types /wrap and needs one tap', () => {
    const c = sessionRitual({ ...base, ritual: 'wrap' })
    expect(c.quote).toBe('/wrap')
    expect(c.danger).toBeFalsy()
    expect(c.ok).toBe('Wrap')
  })

  it('Clear types /clear behind a second tap and says to wrap first', () => {
    const c = sessionRitual({ ...base, ritual: 'clear' })
    expect(c.quote).toBe('/clear')
    expect(c.danger).toBe(true)
    expect(c.note).toContain('Wrap first')
  })
})
