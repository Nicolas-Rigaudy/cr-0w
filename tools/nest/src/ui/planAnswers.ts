import { useState } from 'react'
import type { GateQuestion } from '../data/types'
import { readDraft, writeDraft } from './draft'

// Every question of a plan, report or mockup version, answered in place (item_423): a pick
// per question with choices, words for one without. Each answer is kept as a draft per row
// and question, and leaves as its own point ("q1: url (In the URL)") of answers.vN.md.

const keyOf = (row: string, q: GateQuestion) => `answer.${row}.${q.id}`

// The point a question answer writes: the choice id and its label, else the words.
export function pointOf(q: GateQuestion, v: string): string {
  const t = v.trim()
  if (!t) return ''
  const c = q.choices?.find((x) => x.id === t)
  return c ? `${q.id}: ${c.id} (${c.label})` : `${q.id}: ${t.replace(/\s+/g, ' ')}`
}

export function usePlanAnswers(row: string | undefined, qs: GateQuestion[]) {
  const [, bump] = useState(0)
  // A question with choices starts on its recommended choice; nothing is sent before a click.
  const value = (q: GateQuestion) => (row ? readDraft(keyOf(row, q)) : '') || (q.choices?.length ? q.recommended ?? '' : '')
  const set = (q: GateQuestion, v: string) => {
    if (!row) return
    writeDraft(keyOf(row, q), v)
    bump((n) => n + 1)
  }
  const words = qs.map((q) => pointOf(q, value(q))).filter(Boolean)
  // Blocking questions still without an answer: go, ok and approve wait for them.
  const open = qs.filter((q) => q.blocking && !value(q).trim()).map((q) => q.id)
  const reset = () => {
    if (!row) return
    qs.forEach((q) => writeDraft(keyOf(row, q), ''))
    bump((n) => n + 1)
  }
  return { qs, value, set, words, open, reset }
}
export type PlanAnswers = ReturnType<typeof usePlanAnswers>

// Verbs that validate a version: core refuses them while a blocking question is open.
export const VALIDATING = ['go', 'ok', 'approve']
