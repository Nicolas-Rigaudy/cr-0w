import { useCallback, useState } from 'react'

// A prompt answered from Nest stays hidden until the data shows another prompt or none
// (item_332): core can still return it for a few seconds while the session clears it.
// One store for the page, so an answer given on Desk also hides the prompt in Chat.

type P = { id: string }

export function shownPrompt<T extends P>(p: T | null | undefined, answered: string): T | undefined {
  return p && p.id !== answered ? p : undefined
}

// The answered id to keep after new data: cleared once the prompt is gone or replaced.
export function keptAnswered(p: P | null | undefined, answered: string): string {
  return p && p.id === answered ? answered : ''
}

const byPid = new Map<number, string>()

// The prompt of a session as Nest shows it.
export function promptOf<T extends P>(a: { pid: number; prompt?: T | null }): T | undefined {
  const done = byPid.get(a.pid) ?? ''
  if (!keptAnswered(a.prompt, done)) byPid.delete(a.pid)
  return shownPrompt(a.prompt, done) ?? undefined
}

export const markAnswered = (pid: number, id: string) => { byPid.set(pid, id) }

// Marks a prompt answered and re-renders the caller.
export function useMarkAnswered() {
  const [, bump] = useState(0)
  return useCallback((pid: number, id: string) => {
    markAnswered(pid, id)
    bump((n) => n + 1)
  }, [])
}

export const resetAnswered = () => byPid.clear()
