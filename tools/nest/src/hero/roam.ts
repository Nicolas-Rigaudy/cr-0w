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
