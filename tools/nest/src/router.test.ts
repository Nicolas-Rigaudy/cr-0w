import { afterEach, describe, expect, it, vi } from 'vitest'
import { deskOpening, missionHref, projectHref, redirect, keptUrl, placeOf, savePlace, match, navigate, setReloadOnRoute } from './router'

afterEach(() => {
  setReloadOnRoute(false)
  vi.unstubAllGlobals()
})

const stub = () => {
  const loc = { pathname: '/', search: '', assign: vi.fn(), reload: vi.fn() }
  const hist = { pushState: vi.fn() }
  vi.stubGlobal('location', loc)
  vi.stubGlobal('history', hist)
  vi.stubGlobal('dispatchEvent', vi.fn())
  vi.stubGlobal('PopStateEvent', class { constructor(public type: string) {} })
  return { loc, hist }
}

describe('route change after a new Nest build (item_283)', () => {
  it('routes in place while the page runs the served build', () => {
    const { loc, hist } = stub()
    navigate('/ops')
    expect(hist.pushState).toHaveBeenCalledWith(null, '', '/ops')
    expect(loc.assign).not.toHaveBeenCalled()
  })

  it('loads the next route from core once a new build is served', () => {
    const { loc, hist } = stub()
    setReloadOnRoute(true)
    navigate('/ops')
    expect(loc.assign).toHaveBeenCalledWith('/ops')
    expect(hist.pushState).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('nest.route-reload')).toBe('1')
  })

  it('never reloads for a link to the page already open', () => {
    const { loc } = stub()
    setReloadOnRoute(true)
    navigate('/')
    expect(loc.assign).not.toHaveBeenCalled()
  })
})

describe('a session started off the Desk', () => {
  it('lands on the Desk with its tmux name', () => {
    expect(deskOpening('crow-cr-0w-1 x')).toBe('/desk?tmux=crow-cr-0w-1%20x')
    expect(match('/desk')).toEqual({ tab: 'desk' })
  })
})

describe('keptUrl', () => {
  it('sets the place, drops empty keys, keeps the others', () => {
    expect(keptUrl('https://n/mrs?mr=251&x=1', { mr: 253, tab: 'review', step: null, pane: '' })).toBe('/mrs?mr=253&x=1&tab=review')
    expect(keptUrl('https://n/ops?mode=week', { mode: null, by: false })).toBe('/ops')
  })
})

describe('placeOf', () => {
  it('lands a nav link back on the page\'s last query', () => {
    const m = new Map<string, string>()
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
    expect(placeOf('/mrs', store)).toBe('/mrs')
    savePlace('/mrs', '?mr=251&tab=review', store)
    expect(placeOf('/mrs', store)).toBe('/mrs?mr=251&tab=review')
    expect(placeOf('/desk', store)).toBe('/desk')
  })
})

describe('project pages fold into the board (item_222)', () => {
  it('sends /p/<name> and the old /projects/<name> to the board', () => {
    expect(match('/p/acme-api')).toEqual({ tab: 'projects' })
    expect(match('/projects/cr-0w')).toEqual({ tab: 'projects' })
    expect(redirect('/p/acme-api')).toBe('/projects?p=acme-api')
    expect(redirect('/projects/a%20b/')).toBe('/projects?p=a%20b')
    expect(projectHref('a b')).toBe('/projects?p=a%20b')
    expect(match('/projects')).toEqual({ tab: 'projects' })
  })
})

describe('mission links open the mission on Desk (item_292)', () => {
  it('sends /missions/<id> and /ops?mission=<id> to /desk?mission=<id>', () => {
    expect(redirect('/missions/20261125-plan-nest-desk-bugs')).toBe('/desk?mission=20261125-plan-nest-desk-bugs')
    expect(redirect('/missions/a%20b/')).toBe('/desk?mission=a%20b')
    expect(redirect('/ops', '?mission=m1')).toBe('/desk?mission=m1')
    expect(redirect('/ops/', '?mission=m1&x=1')).toBe('/desk?mission=m1')
    expect(match('/missions/m1')).toEqual({ tab: 'desk' })
    expect(missionHref('a b')).toBe('/desk?mission=a%20b')
  })
  it('keeps Ops without a mission and the bare /missions list on Ops', () => {
    expect(redirect('/ops')).toBeNull()
    expect(redirect('/ops', '?run=r1')).toBeNull()
    expect(redirect('/missions')).toBe('/ops')
    expect(match('/ops')).toEqual({ tab: 'ops' })
  })
})
