// Butler chat (item_176): one conversation with CR-0W, shared by the laptop rail and the
// phone sheet. Core runs the claude process (internal/butler) and serves
// GET /api/butler/<conv>?after=N, POST /api/butler/<conv>/say and POST /api/butler/<conv>/clear.
// A call the butler's settings ask about waits as an open ask until the owner taps
// Allow or Deny (POST /api/butler/<conv>/ask/<id>, item_253). An AskUserQuestion waits for
// the owner's picks on the same route (item_474).

import type { AskAnswer, Question } from './live'
import { viewNow } from './view'

export type ButlerRole = 'you' | 'crow' | 'tool' | 'note' | 'fresh' | 'ask'
export type Surface = 'nest' | 'phone'

export interface ButlerChip { label: string; href: string }

// A supervisor Inbox ask Butler announced once (item_415, core butler.InboxAsk). Options are
// labels in Inbox order; recommend is 1-based, 0 = none. A big ask stays in the Inbox.
export interface InboxAsk {
  id: string
  child?: string
  project?: string
  question: string
  options?: string[]
  recommend?: number
  big?: boolean
}

export interface ButlerMsg {
  seq: number
  ts: string
  role: ButlerRole
  text: string
  surface?: Surface
  account?: string
  chips?: ButlerChip[]
  ask?: InboxAsk
}

// An open permission ask: the exact command, file or call, and when it is denied unanswered.
export interface ButlerAsk {
  id: string
  tool: string
  text: string
  ts: string
  expires: string
  // AskUserQuestion (item_474): answered with the option cards, not Allow or Deny.
  questions?: Question[] | null
}

export interface ButlerView {
  conv: string
  messages: ButlerMsg[]
  partial?: string
  busy: boolean
  queued?: number
  running?: boolean
  account?: string
  last: number
  // Seq of the last clear: messages up to it are gone from the view.
  cleared?: number
  asks?: ButlerAsk[]
}

export interface ButlerApi {
  get(conv: string, after: number): Promise<ButlerView>
  // account: undefined keeps the current one, '' means auto.
  say(conv: string, text: string, surface: Surface, account?: string): Promise<ButlerMsg>
  // A fresh conversation: the next reply starts with no context. The core keeps the transcript.
  clear(conv: string): Promise<ButlerView>
  // Stop the running reply at once. Undefined where the thread cannot be stopped.
  interrupt?(conv: string): Promise<ButlerView>
  // The owner's tap on an open ask; a question ask takes answers (Cancel is a deny).
  answer(conv: string, id: string, allow: boolean, answers?: AskAnswer[]): Promise<void>
}

// Merge a page of new messages into the list by seq: replays and overlaps are dropped.
export function mergeMsgs(have: ButlerMsg[], add: ButlerMsg[]): ButlerMsg[] {
  if (!add.length) return have
  const seen = new Set(have.map((m) => m.seq))
  const out = [...have]
  for (const m of add) if (!seen.has(m.seq)) { out.push(m); seen.add(m.seq) }
  return out.sort((a, b) => a.seq - b.seq)
}

// Typed in the chat, it stops the running reply like the Stop button.
export const isStop = (t: string) => t.trim().toLowerCase() === '/stop'

// Commands the Desk forms handle; everything else is free chat with the butler.
export const isCommand = (t: string) => /^\/(dispatch|session)(\s|$)/.test(t.trim())

type Fetch = (input: string, init?: RequestInit) => Promise<Response>

async function failure(res: Response): Promise<Error> {
  let msg = res.statusText
  try { msg = ((await res.json()) as { error?: string }).error ?? msg } catch { /* not JSON */ }
  return new Error(msg)
}

export function apiButler(base = '/api', get: Fetch = (i, init) => fetch(i, init)): ButlerApi {
  const at = (conv: string) => `${base}/butler/${encodeURIComponent(conv)}`
  return {
    async get(conv, after) {
      const res = await get(`${at(conv)}?after=${after}`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as ButlerView
    },
    async say(conv, text, surface, account) {
      const res = await get(`${at(conv)}/say`, {
        method: 'POST',
        headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, surface, view: viewNow(), ...(account === undefined ? {} : { account }) }),
        cache: 'no-store',
      })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as ButlerMsg
    },
    async clear(conv) {
      const res = await get(`${at(conv)}/clear`, { method: 'POST', headers: { 'X-Crow': '1' }, cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as ButlerView
    },
    async interrupt(conv) {
      const res = await get(`${at(conv)}/interrupt`, { method: 'POST', headers: { 'X-Crow': '1' }, cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as ButlerView
    },
    async answer(conv, id, allow, answers) {
      const res = await get(`${at(conv)}/ask/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(answers ? { answers } : { allow }),
        cache: 'no-store',
      })
      if (!res.ok) throw await failure(res)
    },
  }
}

// In-memory butler for fixtures and screenshots: a seeded exchange, and a canned reply
// one tick after each message.
export function fixtureButler(now: Date, seed: ButlerMsg[] = [], asks: ButlerAsk[] = []): ButlerApi {
  const convs = new Map<string, { msgs: ButlerMsg[]; busy: boolean; account?: string; cleared: number; seq: number; asks: ButlerAsk[] }>()
  const conv = (c: string) => {
    let v = convs.get(c)
    if (!v) {
      const msgs = c === 'main' ? structuredClone(seed) : []
      convs.set(c, (v = { msgs, busy: false, cleared: 0, seq: msgs.at(-1)?.seq ?? 0, asks: c === 'main' ? structuredClone(asks) : [] }))
    }
    return v
  }
  const ts = now.toISOString()
  return {
    async get(c, after) {
      const v = conv(c)
      return { conv: c, messages: v.msgs.filter((m) => m.seq > after), busy: v.busy, account: v.account, last: v.seq, cleared: v.cleared, asks: v.asks }
    },
    async say(c, text, surface, account) {
      const v = conv(c)
      if (account !== undefined) v.account = account || undefined
      const m: ButlerMsg = { seq: ++v.seq, ts, role: 'you', text, surface }
      v.msgs.push(m)
      v.busy = true
      setTimeout(() => {
        if (!v.busy) return // stopped
        v.msgs.push({ seq: ++v.seq, ts, role: 'crow', text: 'Noted. Nothing else waits on you.', account: v.account ?? 'auto' })
        v.busy = false
      }, 400)
      return m
    },
    async clear(c) {
      const v = conv(c)
      v.msgs = []
      v.busy = false
      v.cleared = ++v.seq
      return { conv: c, messages: [], busy: false, account: v.account, last: v.seq, cleared: v.cleared }
    },
    async interrupt(c) {
      const v = conv(c)
      if (v.busy) v.msgs.push({ seq: ++v.seq, ts, role: 'note', text: 'Stopped.' })
      v.busy = false
      return { conv: c, messages: [], busy: false, account: v.account, last: v.seq }
    },
    async answer(c, id, allow, answers) {
      const v = conv(c)
      const a = v.asks.find((x) => x.id === id)
      if (!a) throw new Error('no open ask with this id')
      v.asks = v.asks.filter((x) => x !== a)
      const text = answers ? `Answered: ${a.text}` : `${allow ? 'Allowed' : 'Denied'}: ${a.text}`
      v.msgs.push({ seq: ++v.seq, ts, role: 'note', text })
    },
  }
}
