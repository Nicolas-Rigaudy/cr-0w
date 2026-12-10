import { useEffect, useRef } from 'react'
import type { Snapshot } from '../data/feed'
import { motionOn } from '../motion/system'
import { diffFacts, emit, factsOf, firstOfEach, fx, refreshDue, type Change, type Facts } from './events'

const q = (sel: string) => document.querySelector(sel)
const inboxTab = () => q('.top .pills a[href="/inbox"]')
const id = (k = '') => CSS.escape(k)

// The page element an event is about, when it is on screen.
function target(c: Change): Element | null {
  switch (c.kind) {
    case 'launch': return q(`[data-sess="${id(c.key)}"]`)
    case 'dispatch': case 'run': return q(`[data-run="${id(c.key)}"]`)
    case 'mr': { const a = q(`#main a[href="${id(c.key)}"]`); return a?.closest('.mrow, .mrsum, .irow, li, tr') ?? a }
    case 'answered': return q(`.irow.done[data-id="${id(c.key)}"]`)
    case 'mail': return inboxTab()
    case 'down': return q('.top .link-down')
    default: return null
  }
}

// The page title the route lands on: the first visible h1 of the page.
const titleOf = () => [...document.querySelectorAll('#main h1')].find((h) => h.getBoundingClientRect().width > 1) ?? null

// Rows on screen by their text, to flash the ones a refresh changed.
const ROWS = '#main .mrow, #main .irow'
const rowKey = (el: Element) => (el as HTMLElement).dataset.sess ?? (el as HTMLElement).dataset.run ?? (el as HTMLElement).dataset.id ?? el.querySelector('b')?.textContent ?? ''
function rowTexts(): Map<string, string> {
  const m = new Map<string, string>()
  document.querySelectorAll(ROWS).forEach((el) => { const k = rowKey(el); if (k) m.set(k, el.textContent ?? '') })
  return m
}

const ROUTE_WAIT_MS = 450

// App events (item_420 S3): turns snapshots, routes and theme changes into head events and page
// effects. Each refresh sends the head one event (the most telling); every change gets its effect.
export function useAppEvents(snap: Snapshot | null, path: string, theme: string) {
  const facts = useRef<Facts | null>(null)
  const texts = useRef<Map<string, string> | null>(null)
  const lastRefresh = useRef(0)
  const loaded = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!snap) return
    const prev = facts.current
    const next = factsOf(snap)
    facts.current = next
    const was = texts.current
    texts.current = rowTexts()
    // Sections that loaded after the first snapshot.
    const have = new Set(Object.entries(snap.sections).filter(([, b]) => b?.data).map(([k]) => k))
    const late = loaded.current ? [...have].filter((k) => !loaded.current!.has(k)) : []
    loaded.current = have
    if (!prev || !motionOn()) return
    const cs = firstOfEach(diffFacts(prev, next))
    for (const c of cs) {
      const el = target(c)
      if (c.kind === 'mr' && !c.ok) continue
      fx(c.kind === 'mail' ? el?.querySelector('.badge-t') : el, c.kind)
    }
    if (cs.length) { const c = cs[0]; emit({ kind: c.kind, el: target(c), ok: c.ok }); return }
    if (late.length) { const m = q('#main'); fx(m, 'load'); emit({ kind: 'load', el: m }); return }
    if (!was || !refreshDue(lastRefresh.current, Date.now())) return
    const changed = [...document.querySelectorAll(ROWS)].filter((el) => { const k = rowKey(el), t = was.get(k); return t !== undefined && t !== el.textContent })
    if (!changed.length) return
    lastRefresh.current = Date.now()
    changed.slice(0, 6).forEach((el) => fx(el, 'refresh'))
    emit({ kind: 'refresh' })
  }, [snap])

  // Route: after the page entry has started, the head taps the new page title. A quick next
  // route cancels it.
  const firstPath = useRef(true)
  useEffect(() => {
    if (firstPath.current) { firstPath.current = false; return }
    if (!motionOn()) return
    const t = window.setTimeout(() => emit({ kind: 'route', el: titleOf() }), ROUTE_WAIT_MS)
    return () => clearTimeout(t)
  }, [path])

  // Theme switch: the head sweeps a scan line and the new theme wipes in behind it.
  const firstTheme = useRef(true)
  useEffect(() => {
    if (firstTheme.current) { firstTheme.current = false; return }
    if (!motionOn()) return
    fx(q('.app'), 'theme')
    emit({ kind: 'theme' })
  }, [theme])
}
