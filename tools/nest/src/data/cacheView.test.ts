import { describe, expect, it } from 'vitest'
import { askAgent, cacheLine } from './cacheView'
import type { Agent } from './live'

describe('cacheLine', () => {
  it('shows minutes left while hot', () => {
    expect(cacheLine({ hot: true, ttl_s: 3600, cold_in_s: 1370, context_tokens: 114268, resume_usd: 0.91 })).toBe('cache hot 23m · 114k · resume $0.91')
  })
  it('shows cold without minutes', () => {
    expect(cacheLine({ hot: false, ttl_s: 3600, cold_in_s: 0, context_tokens: 82142, resume_usd: 0.66 })).toBe('cache cold · 82k · resume $0.66')
  })
  it('rounds the last seconds up to one minute', () => {
    expect(cacheLine({ hot: true, ttl_s: 300, cold_in_s: 20, context_tokens: 5000, resume_usd: null })).toBe('cache hot 1m · 5k')
  })
  it('marks an unknown TTL', () => {
    expect(cacheLine({ hot: null, ttl_s: null, cold_in_s: null, context_tokens: 82142, resume_usd: 0.66 })).toBe('cache ? · 82k · resume $0.66')
  })
  it('hides without a cache or context', () => {
    expect(cacheLine(null)).toBeNull()
    expect(cacheLine({ hot: true, ttl_s: 3600, cold_in_s: 60, context_tokens: 0, resume_usd: 0 })).toBeNull()
  })
})

describe('askAgent', () => {
  const a = (account: string, launcher_pid: number) => ({ kind: 'session', pid: 1, account, project: 'p', cwd: '/', launcher_pid }) as Agent
  it('matches account and launcher pid', () => {
    const agents = [a('x', 7), a('y', 7)]
    expect(askAgent({ account: 'y', pid: 7 }, agents)).toBe(agents[1])
    expect(askAgent({ account: 'y', pid: 8 }, agents)).toBeNull()
    expect(askAgent(undefined, agents)).toBeNull()
  })
})
