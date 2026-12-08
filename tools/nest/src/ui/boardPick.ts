import { useState } from 'react'
import type { AskCards, GateChoice } from '../data/types'
import { cardsOf, EMPTY, ready, toggle, toggleOther, type CardState } from './askCards'

// Board asks (item_392): selecting a board's card marks the pick, each board takes its own
// comment, the general note goes with them, and nothing leaves before Approve and send.
// A comment on a board left unpicked joins the general note (cardsOf loose), so none is lost.

export const START: CardState = EMPTY

// select marks a board. In single mode a second click on the picked board keeps it;
// another board swaps the pick. In multi mode a click toggles it.
export function select(s: CardState, id: string, multi: boolean): CardState {
  return !multi && s.picked.length === 1 && s.picked[0] === id ? s : toggle(s, id, multi)
}

export const other = (s: CardState, multi: boolean): CardState => toggleOther(s, multi)
export const otherText = (s: CardState, text: string): CardState => ({ ...s, otherText: text })
export const note = (s: CardState, text: string): CardState => ({ ...s, note: text })
export const noteFor = (s: CardState, id: string, text: string): CardState => ({ ...s, notes: { ...s.notes, [id]: text } })

// The answer as sent, kept so the answered view shows before the inbox refresh lands.
export interface Sent {
  cards: AskCards
  at: string
}

type St = { key?: string; v: CardState; sent?: Sent; busy: boolean; err: string }

// useBoardPick holds the pick of one ask and starts clean on another one.
export function useBoardPick(key: string | undefined, choices: GateChoice[], send: (c: AskCards) => Promise<void>) {
  const [st, setSt] = useState<St>({ key, v: START, busy: false, err: '' })
  const fresh: St = { key, v: START, busy: false, err: '' }
  const cur = st.key === key ? st : fresh
  const set = (f: (p: CardState) => CardState) =>
    setSt((p) => {
      const base = p.key === key ? p : fresh
      return { ...base, v: f(base.v), err: '' }
    })
  const answer = cardsOf(cur.v, choices, true)
  const approve = async () => {
    if (cur.busy || cur.sent || !ready(answer)) return
    const cards = answer
    setSt((p) => ({ ...p, busy: true, err: '' }))
    try {
      await send(cards)
      setSt((p) => (p.key === key ? { ...p, busy: false, sent: { cards, at: new Date().toISOString() } } : p))
    } catch (e) {
      setSt((p) => (p.key === key ? { ...p, busy: false, err: e instanceof Error ? e.message : String(e) } : p))
    }
  }
  return {
    v: cur.v,
    answer,
    ready: ready(answer),
    sent: cur.sent,
    busy: cur.busy,
    err: cur.err,
    select: (id: string, multi: boolean) => set((p) => select(p, id, multi)),
    other: (multi: boolean) => set((p) => other(p, multi)),
    otherText: (t: string) => set((p) => otherText(p, t)),
    note: (t: string) => set((p) => note(p, t)),
    noteFor: (id: string, t: string) => set((p) => noteFor(p, id, t)),
    approve,
  }
}
