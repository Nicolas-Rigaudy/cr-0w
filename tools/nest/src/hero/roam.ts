// Roaming head cues (item_405 step 8): the Desk and the header tell the folded-rail head what just
// happened and which element it is about. The head flies to the element only on a cue.
export type CueKind = 'fail' | 'ask' | 'inbox'
export interface Cue { kind: CueKind; el: Element }

const subs = new Set<(c: Cue) => void>()
export const cue = (kind: CueKind, el: Element | null | undefined) => { if (el) subs.forEach((f) => f({ kind, el })) }
export const onCue = (f: (c: Cue) => void) => { subs.add(f); return () => { subs.delete(f) } }

// A value seen before that changed: the first sighting of a row or count is not an event.
export function changed<T>(seen: Map<string, T>, key: string, v: T): boolean {
  const had = seen.has(key), prev = seen.get(key)
  seen.set(key, v)
  return had && prev !== v
}

export interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }
export interface Spot { x: number; y: number }

// Where the head stops for a cue: beside the target's right end, or under a nav link.
export function stopFor(kind: CueKind, r: Box, w: number, h: number): Spot {
  if (kind === 'inbox') return { x: r.left - w * 0.1, y: r.bottom + 6 }
  return { x: r.right - w * 0.18, y: r.top + r.height / 2 - h / 2 }
}

// Where it rests: on the Moving block's right edge while sessions run, else bottom right.
export function restFor(moving: Box | null, vw: number, vh: number, w: number, h: number): Spot {
  if (moving) return { x: moving.right - w * 0.55, y: Math.max(8, moving.top - h * 0.25) }
  return { x: vw - w - 8, y: vh - h - 60 }
}

// Where it looks when it arrives: toward the target, from the head's side.
export const lookFor = (kind: CueKind) => (kind === 'inbox' ? { yaw: -8, pitch: -7 } : { yaw: -24, pitch: 2 })

// The rail strip is the head's home: it comes out of it and goes back into it.
export function dockFor(strip: Box, w: number): Spot {
  return { x: strip.left + strip.width / 2 - w / 2, y: strip.top + 8 }
}

// Chat morph (item_420 S1): the rail head slot is where the roaming head grows into when the rail
// opens, and where it starts from when the rail folds. Transform origin is the top centre.
export function slotFor(r: Box, w: number): Spot & { scale: number } {
  return { x: r.left + r.width / 2 - w / 2, y: r.top, scale: r.width / w }
}

// The rail head leaves its last box here as it unmounts; the roaming head starts from it if fresh.
let slot: { r: Box; at: number } | null = null
export function keepSlot(r: Box, at = Date.now()) { if (r.width > 0) slot = { r, at } }
export function takeSlot(maxAge = 1000, now = Date.now()): Box | null {
  const s = slot
  slot = null
  return s && now - s.at <= maxAge ? s.r : null
}

// Needs you first (item_420 S2): what waits on the owner, most urgent first. A failed turn or a
// blocked ask, then an MR to review, then an Inbox ask, then anything else in Needs you.
export const RANK = { fail: 0, mr: 1, inbox: 2, other: 3 } as const
export interface Want { kind: CueKind; rank: number; key: string }
export function topWant<T extends Want>(ws: T[]): T | null {
  let best: T | null = null
  for (const w of ws) if (!best || w.rank < best.rank) best = w
  return best
}

// The head points at a want once, then every REPEAT_MS while it stays unanswered; the owner
// hovering or clicking the target marks it seen and the pointing stops. Kept across mounts.
export const REPEAT_MS = 120_000
export class Nag {
  private last = new Map<string, number>()
  private seen = new Set<string>()
  due(key: string, now: number): boolean {
    if (this.seen.has(key)) return false
    const l = this.last.get(key)
    if (l !== undefined && now - l < REPEAT_MS) return false
    this.last.set(key, now)
    return true
  }
  pointed(key: string, now: number) { this.last.set(key, now) }
  see(key: string) { this.seen.add(key) }
}
export const nag = new Nag()

// Small reactions (item_420 S4): the head answers in place, no flight. A run done green nods, an
// MR merged or its pipeline turning green presents, a quota running low glances at its meter.
export type ReactKind = 'nod' | 'present' | 'meter'
export interface Reaction { kind: ReactKind; el?: Element | null }
const rsubs = new Set<(r: Reaction) => void>()
export const react = (kind: ReactKind, el?: Element | null) => rsubs.forEach((f) => f({ kind, el }))
export const onReact = (f: (r: Reaction) => void) => { rsubs.add(f); return () => { rsubs.delete(f) } }

// An MR merged today or one of the owner's pipelines turned green since the last look. The first
// look only records what is there.
export interface MrSeen { url: string; ref: string; pipeline: string }
export function mrGreen(seen: Map<string, string>, mine: MrSeen[], merged: MrSeen[]): boolean {
  const first = !seen.has('')
  seen.set('', '1')
  let hit = false
  for (const m of mine) if (changed(seen, `p:${m.url || m.ref}`, m.pipeline) && m.pipeline === 'passed') hit = true
  for (const m of merged) {
    const k = `m:${m.url || m.ref}`
    if (!seen.has(k)) { seen.set(k, '1'); if (!first) hit = true }
  }
  return hit
}

// Quota past 85% used: the first account whose 5h share left drops under 15 since the last look.
export const QUOTA_LOW = 15
export function quotaDrop(seen: Map<string, boolean>, accts: { account: string; h: number }[]): string | null {
  let hit: string | null = null
  for (const q of accts) if (changed(seen, q.account, q.h < QUOTA_LOW) && q.h < QUOTA_LOW) hit ??= q.account
  return hit
}

// Night hours dim the head and half close its eyes; an owner idle 2 minutes gets watched.
export const isNight = (d: Date) => d.getHours() >= 22 || d.getHours() < 7
export const OWNER_IDLE_MS = 120_000
// Eyes toward a point on screen, from the head's centre.
export const lookAt = (px: number, py: number, hx: number, hy: number) =>
  ({ yaw: Math.max(-24, Math.min(24, (px - hx) / 24)), pitch: Math.max(-7, Math.min(7, (py - hy) / 40)) })
