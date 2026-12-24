import { useState } from 'react'
import { ApiError } from '../data/api'
import type { Snapshot } from '../data/feed'
import type { AskCards, InboxItem, InboxVerb, Mission } from '../data/types'
import type { UseAction } from '../data/useAction'
import { useSource } from '../data/useData'
import { useDraft, writeDraft } from './draft'

// Answering an inbox row inline (item_168). A 409 refetches; when the mission moved on,
// the newer question takes its place and the note stays.

export const REJECT: InboxVerb[] = ['no', 'abandon', 'reject']
// A crow ask row (item_348): no mission, answered through /api/asks.
const ASK = 'ask/'
const APPROVAL = 'approval/'
export const isAsk = (r: InboxItem) => r.source === 'ask'
// An AFK decision row (item_353): no mission, answered through /api/decisions with the
// option number and the note.
export const isAfk = (r: InboxItem) => r.source === 'afk'
// A work approval row (item_175): no mission, answered through /api/approvals with the hash
// of the text on screen.
export const isApproval = (r: InboxItem) => r.source === 'approval'
export const verbLabel = (v: InboxVerb) => v[0].toUpperCase() + v.slice(1)
// The lead a pick sends: a crow ask takes the option number, a mission row "q1: id (label)".
export const pickLead = (r: InboxItem, qid: string | undefined, id: string, label?: string) =>
  isAsk(r) || isAfk(r) ? id : `${qid ?? 'pick'}: ${id}${label ? ` (${label})` : ''}`
// Rows the reader can answer: a mission row needs its mission, a crow ask has none.
export const answerable = (r: InboxItem | undefined, m: Mission | undefined): r is InboxItem => !!r && (!!m || isAsk(r) || isAfk(r) || isApproval(r))
// The question part of a row id (<mission>/v<N>/<question>), empty for the version row.
const question = (r: InboxItem) => r.id.slice(r.mission.length).replace(/^\/v\d+/, '')

// The open row to answer now: the one asked for, else the same question on a newer version.
export function current(inbox: InboxItem[], asked: InboxItem): InboxItem | undefined {
  const same = inbox.find((r) => r.id === asked.id && r.state === 'open')
  if (same) return same
  // Another approval is another text: never the next one in its place.
  if (isApproval(asked)) return undefined
  return inbox
    .filter((r) => r.mission === asked.mission && r.state === 'open' && r.type !== 'fyi' && question(r) === question(asked))
    .sort((a, b) => b.version - a.version)[0]
}

// askBody is what a crow ask gets: the option number alone, the words alone, or a pick
// with the typed note as cards (item_349) so the note is kept.
export function askBody(lead: string | undefined, text: string): string | AskCards {
  const note = text.trim()
  if (!lead) return text
  return note ? { picks: [{ option: Number(lead) }], other: '', note } : lead
}

// The pending id of an answer: its row leaves the list while it is pending (item_377).
export const answerId = (id: string) => `item:${id}`

// An AFK row id ends in the place of the decision in the list, and a decision added above
// moves it (item_549). The draft stays with its question, not with the place.
export const draftKey = (r: InboxItem | undefined) =>
  `answer.${r && isAfk(r) ? `${r.id.slice(0, r.id.lastIndexOf(':'))}:${r.ask}` : r?.id ?? ''}`
// What the row on screen asks: the same id with another text is another question.
export interface Shown { id?: string; ask?: string; swapped: boolean }
export function shownNext(was: Shown, r: InboxItem | undefined): Shown {
  const ask = r && isAfk(r) ? r.ask : undefined
  if (was.id === r?.id && was.ask === ask) return was
  return { id: r?.id, ask, swapped: !!r && isAfk(r) && was.id === r.id }
}

// With `fast` the row leaves at the click and the call runs behind; a refusal brings it back
// with the message and the draft kept. `shown` is the AFK question on screen, sent with the
// answer; `stale` runs on a 409, to read the question again.
export function useAnswer(asked: InboxItem | undefined, inbox: InboxItem[], missions: Mission[], refresh: () => Promise<void>, fast?: UseAction<Snapshot>, shown?: string, stale?: () => void) {
  const act = useSource().actions
  const [text, setText] = useDraft(draftKey(asked))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [moved, setMoved] = useState(false)
  const [key, setKey] = useState(asked?.id)
  // A new selection starts clean.
  if (asked?.id !== key) {
    setKey(asked?.id); setError(''); setMoved(false)
  }
  const item = asked && current(inbox, asked)
  const m = asked && missions.find((x) => x.id === asked.mission)
  const newer = moved && !!item && !!asked && item.id !== asked.id

  // lead names a picked option ("q1: url"); the note follows it. A crow ask takes the
  // option number alone, else the owner's words. full is a composed answer (doc comments,
  // item_351) sent as the whole text. True once sent.
  // words are answer points, one per question (item_423); a mission row sends them ahead of the note.
  const send = async (verb: InboxVerb, lead?: string, full?: string, words?: string[]): Promise<boolean> => {
    if (!answerable(item, m)) return false
    const body = full ?? (lead ? [lead, text.trim()].filter(Boolean).join('. ') : text)
    const call = async () => {
      if (isAfk(item)) {
        if (!lead) throw new Error('Pick an option first.')
        return act.decisionAnswer(item.id, lead, text.trim(), shown ?? item.ask)
      }
      if (isApproval(item)) {
        if (verb !== 'approve' && verb !== 'reject') throw new Error('Approve or Reject.')
        return act.approvalAnswer(item.id.slice(APPROVAL.length), verb, item.approval!.hash, verb === 'reject' ? text.trim() : '')
      }
      if (isAsk(item)) return act.askAnswer(item.id.slice(ASK.length), full ?? askBody(lead, text))
      return act.missionAnswer(m!.id, item.id, verb, body, m!.version, words)
    }
    if (fast) {
      setError('')
      const id = answerId(item.id)
      return fast.run(id, async () => {
        try {
          return await call()
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) { setMoved(true); stale?.() }
          throw e
        }
      }, {
        until: (s) => !s.inbox.some((r) => r.id === item.id && r.state === 'open'),
        done: () => writeDraft(draftKey(item), ''),
      })
    }
    setBusy(true)
    setError('')
    try {
      await call()
      setText('')
      await refresh()
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        await refresh()
        setMoved(true)
      }
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  const pending = !!fast && !!item && fast.pending(answerId(item.id))
  return { item, mission: m, text, setText, busy: busy || pending, error: error || (fast && item ? fast.error(answerId(item.id)) : ''), newer, send }
}
