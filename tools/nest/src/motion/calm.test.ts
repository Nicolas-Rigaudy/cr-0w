import { afterEach, describe, expect, it, vi } from 'vitest'

// The motion engine reads this browser's choice once, at load.
async function load(stored: string | null, reduced = false) {
  vi.resetModules()
  const store = new Map<string, string>(stored ? [['nest.motion', stored]] : [])
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', { documentElement: { animate: () => null, dataset: {} }, addEventListener: () => {} })
  vi.stubGlobal('location', { search: '', reload: vi.fn() })
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
  vi.stubGlobal('addEventListener', () => {})
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  return { m: await import('./system'), store }
}

afterEach(() => vi.unstubAllGlobals())

describe('calm mode', () => {
  it('turns motion off and keeps the choice offered', async () => {
    const { m } = await load('calm')
    expect(m.motionOn()).toBe(false)
    expect(m.motionChoice()).toBe('calm')
  })

  it('is on by default', async () => {
    const { m } = await load(null)
    expect(m.motionChoice()).toBe(null)
    expect(m.motionOn()).toBe(true)
  })

  it('stays off when the system asks for reduced motion', async () => {
    const { m } = await load(null, true)
    expect(m.motionOn()).toBe(false)
  })

  it('stores the choice and reloads', async () => {
    const { m, store } = await load('calm')
    m.setCalm(false)
    expect(store.get('nest.motion')).toBe('preview')
    expect(location.reload).toHaveBeenCalled()
  })

  it('leaves motion off when the system asks for reduced motion', async () => {
    const { m } = await load('calm', true)
    expect(m.reducedMotion()).toBe(true)
  })
})
