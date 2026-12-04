import { useState } from 'react'
import type { AskCards, GateChoice } from '../data/types'

// The answer of a crow ask as option cards (item_349, option A): picked cards with a note
// each, Other with its text, a general note. Nothing is picked at first, the recommended
// option included. A note stays when its card is unpicked and picked again.

export interface CardState {
  picked: string[] // choice ids
  notes: Record<string, string>
  other: boolean
  otherText: string
  note: string
}

export const EMPTY: CardState = { picked: [], notes: {}, other: false, otherText: '', note: '' }

// toggle picks or unpicks a card. A single pick replaces the last one, Other included.
export function toggle(s: CardState, id: string, multi: boolean): CardState {
  if (s.picked.includes(id)) return { ...s, picked: s.picked.filter((x) => x !== id) }
  return multi ? { ...s, picked: [...s.picked, id] } : { ...s, picked: [id], other: false }
}

export function toggleOther(s: CardState, multi: boolean): CardState {
  if (s.other) return { ...s, other: false }
  return multi ? { ...s, other: true } : { ...s, other: true, picked: [] }
}

const clean = (t: string) => t.trim().replace(/\s+/g, ' ')

// cardsOf is the body core takes: picks in option order, choice id "n" is option n.
// loose (item_350, boards): a note on an image left unpicked joins the general note as
// "A Label: note", so no note on a board is lost.
export function cardsOf(s: CardState, choices: GateChoice[], loose = false): AskCards {
  const picks = choices.filter((c) => s.picked.includes(c.id)).map((c) => {
    const note = clean(s.notes[c.id] ?? '')
    return note ? { option: Number(c.id), note } : { option: Number(c.id) }
  })
  const left = !loose ? [] : choices.flatMap((c, n) => {
    const t = clean(s.notes[c.id] ?? '')
    return t && !s.picked.includes(c.id) ? [`${String.fromCharCode(65 + n)} ${c.label}: ${t}`] : []
  })
  return { picks, other: s.other ? clean(s.otherText) : '', note: [...left, clean(s.note)].filter(Boolean).join('; ') }
}

// ready: at least one pick, or Other with its text.
export const ready = (c: AskCards) => c.picks.length > 0 || !!c.other

// The footer line: "4 picked · 2 notes · general note".
export function summaryOf(c: AskCards): string[] {
  const n = c.picks.length + (c.other ? 1 : 0)
  const notes = c.picks.filter((p) => p.note).length
  return [`${n} picked`, ...(notes ? [`${notes} note${notes > 1 ? 's' : ''}`] : []), ...(c.note ? ['general note'] : [])]
}

// The rows of the confirm sheet: one per pick with its note, Other, the general note.
export function reviewRows(c: AskCards, choices: GateChoice[]): Array<[string, string]> {
  const label = (o: number) => choices.find((x) => x.id === String(o))?.label ?? `Option ${o}`
  return [
    ...c.picks.map((p): [string, string] => [`${p.option} ${label(p.option)}`, p.note ? `note: ${p.note}` : 'no note']),
    ...(c.other ? [['Other', c.other] as [string, string]] : []),
    ...(c.note ? [['General note', c.note] as [string, string]] : []),
  ]
}

// useCards holds the card state of one ask and starts clean on another one.
export function useCards(key: string | undefined) {
  const [s, set] = useState<{ key?: string; v: CardState }>({ key, v: EMPTY })
  const v = s.key === key ? s.v : EMPTY
  const update = (f: (x: CardState) => CardState) => set((p) => ({ key, v: f(p.key === key ? p.v : EMPTY) }))
  return { v, update, reset: () => set({ key, v: EMPTY }) }
}
