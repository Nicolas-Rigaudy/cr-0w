import { useEffect, useRef, useState } from 'react'
import type { AskCards, GateChoice } from '../data/types'
import { cardsOf, EMPTY, toggle, toggleOther, type CardState } from './askCards'

// Board asks (item_381): selecting a board is the pick. The pick sends itself after a
// short window that Undo cancels; selecting another board swaps it. Typing in the note holds the
// window (the Other text too); leaving it starts the window again in full. Times are passed in so the machine
// is tested without a clock.

export const WINDOW = 3000

export interface PickState {
  cards: CardState
  due?: number // when the pick sends, undefined while nothing is armed
  held: boolean // the note has focus
}

export const START: PickState = { cards: EMPTY, held: false }

const arm = (cards: CardState, at: number, held: boolean): PickState => ({
  cards,
  held,
  due: cards.picked.length > 0 || (cards.other && cards.otherText.trim()) ? at + WINDOW : undefined,
})

// select picks a board. In single mode a second click on the picked board keeps it and
// restarts the window; another board swaps the pick.
export function select(s: PickState, id: string, multi: boolean, at: number): PickState {
  const cards = !multi && s.cards.picked.includes(id) && s.cards.picked.length === 1 ? s.cards : toggle(s.cards, id, multi)
  return arm(cards, at, s.held)
}

export const other = (s: PickState, multi: boolean, at: number): PickState => arm(toggleOther(s.cards, multi), at, s.held)

export const otherText = (s: PickState, text: string, at: number): PickState => arm({ ...s.cards, otherText: text }, at, s.held)

export const note = (s: PickState, text: string): PickState => ({ ...s, cards: { ...s.cards, note: text } })

// undo clears the pick and keeps the note.
export const undo = (s: PickState): PickState => ({ ...s, cards: { ...s.cards, picked: [], other: false }, due: undefined })

// hold pauses the window while the note has focus; blur gives the full window again.
export function hold(s: PickState, on: boolean, at: number): PickState {
  if (on) return { ...s, held: true }
  return { ...s, held: false, due: s.due === undefined ? undefined : at + WINDOW }
}

export const isDue = (s: PickState, at: number) => s.due !== undefined && !s.held && at >= s.due

// left is the share of the window still to run, 0..1, for the progress bar.
export const left = (s: PickState, at: number) => (s.due === undefined ? 0 : Math.max(0, Math.min(1, (s.due - at) / WINDOW)))

// The answer as sent: what the owner picked, in option order.
export interface Sent {
  cards: AskCards
  at: string
}

// useBoardPick holds the pick of one ask and sends it when the window runs out. A sent
// pick is kept locally so the answered view shows before the inbox refresh lands.
export function useBoardPick(key: string | undefined, choices: GateChoice[], send: (c: AskCards) => Promise<void>) {
  const [st, setSt] = useState<{ key?: string; v: PickState; sent?: Sent; busy: boolean; err: string }>({ key, v: START, busy: false, err: '' })
  const cur = st.key === key ? st : { key, v: START, busy: false, err: '' as string, sent: undefined }
  const [now, setNow] = useState(() => Date.now())
  const sendRef = useRef(send)
  sendRef.current = send

  const set = (f: (p: PickState) => PickState) =>
    setSt((p) => {
      const base = p.key === key ? p : { key, v: START, busy: false, err: '' }
      return { ...base, v: f(base.v), err: '' }
    })

  // Tick while armed so the bar moves, fire when due.
  useEffect(() => {
    const v = cur.v
    if (v.due === undefined || v.held || cur.busy || cur.sent) return
    if (Date.now() >= v.due) {
      const cards = cardsOf(v.cards, choices, true)
      setSt((p) => ({ ...p, busy: true }))
      sendRef.current(cards).then(
        () => setSt((p) => (p.key === key ? { ...p, busy: false, v: { ...p.v, due: undefined }, sent: { cards, at: new Date().toISOString() } } : p)),
        (e: unknown) => setSt((p) => (p.key === key ? { ...p, busy: false, v: { ...p.v, due: undefined }, err: e instanceof Error ? e.message : String(e) } : p)),
      )
      return
    }
    const t = setTimeout(() => setNow(Date.now()), 100)
    return () => clearTimeout(t)
  })

  return {
    v: cur.v,
    sent: cur.sent,
    busy: cur.busy,
    err: cur.err,
    left: left(cur.v, now),
    select: (id: string, multi: boolean) => set((p) => select(p, id, multi, Date.now())),
    other: (multi: boolean) => set((p) => other(p, multi, Date.now())),
    otherText: (t: string) => set((p) => otherText(p, t, Date.now())),
    note: (t: string) => set((p) => note(p, t)),
    undo: () => set(undo),
    hold: (on: boolean) => set((p) => hold(p, on, Date.now())),
  }
}
