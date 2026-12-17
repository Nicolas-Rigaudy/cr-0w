import type { GateAnswer } from './types'

// The answer part of GET /api/asks/{id} (core mission.Ask, item_381): option numbers become
// choice ids ("1", "2", ...) as the question's choices use.
export interface CoreAsk {
  title?: string
  summary?: string
  state?: 'open' | 'answered' | 'dropped'
  multi?: boolean
  other?: boolean
  answered?: string | null
  answer?: { picks?: number[] | null; pick_notes?: string[]; other?: string; note?: string; surface?: string } | null
  delivery?: { state?: string } | null
}

export function gateAnswerOf(a: CoreAsk | undefined): GateAnswer | undefined {
  const x = a?.answer
  if (!x) return undefined
  return {
    picks: (x.picks ?? []).map(String),
    notes: x.pick_notes,
    other: x.other || undefined,
    note: x.note || undefined,
    at: a.answered ?? undefined,
    surface: x.surface || undefined,
    delivery: a.delivery?.state,
  }
}
