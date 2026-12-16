// Butler is the front desk for the supervisor (item_415). The Butler chat lists one thread per
// conversation: CR-0W first, then the supervisor (GET /api/supervisor, POST /api/supervisor/say).

import type { ButlerApi, ButlerMsg, ButlerView, InboxAsk } from './butler'
import type { SupervisorFeed } from './supervisorCard'

export type Thread = { kind: 'butler' } | { kind: 'supervisor' }

export const threadKey = (t: Thread) => t.kind

// The supervisor's display name: one place, so a rename is one line.
export const SUPERVISOR_NAME = 'R4-VN'

// Opens the chat pane on the supervisor thread (item_416): the thread pick and the rail listen.
export const OPEN_SUPERVISOR = 'nest:supervisor'
export function openSupervisor() {
  try { localStorage.setItem('nest.thread', 'supervisor') } catch { /* storage off: the event still picks it */ }
  dispatchEvent(new Event(OPEN_SUPERVISOR))
}

// The threads in sidebar order: CR-0W always first, the supervisor when the core has one.
// Child sessions stay on the Desk, never in the chat.
export function threadsOf(supervisor: boolean): Thread[] {
  return [{ kind: 'butler' }, ...(supervisor ? [{ kind: 'supervisor' } as Thread] : [])]
}

const LABEL_MAX = 64
const FROM_ATTR = /<channel\b[^>]*\bfrom="([^"]*)"[^>]*>\n?/
const PREFIX = new RegExp(`^\\s*\\[([^\\]\\n]{1,${LABEL_MAX}})\\] `)
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

// A line another agent forwarded (`cdx send --from LABEL`, bin/crow_approval.py): the channel's from
// attribute, else its [LABEL] prefix. Null for the owner's own words.
export function agentLine(text: string): { from: string; text: string } | null {
  let body = text
  let from = ''
  const m = FROM_ATTR.exec(text)
  if (m) {
    from = unescape(m[1]).trim()
    body = text.slice(m.index + m[0].length).replace(/<\/channel>\s*$/, '')
  }
  const p = PREFIX.exec(body)
  if (p) {
    from ||= p[1].trim()
    if (p[1].trim() === from) body = body.slice(p[0].length)
  }
  return from ? { from, text: body.trim() } : null
}

// The buttons of a small ask: the recommendation first as 0, the other options numbered in Inbox
// order from 1. option is the 1-based Inbox option the answer route takes.
export function askButtons(a: InboxAsk): Array<{ n: number; option: number; label: string; rec: boolean }> {
  const opts = a.options ?? []
  const rec = a.recommend && a.recommend <= opts.length ? a.recommend : 0
  const out = rec ? [{ n: 0, option: rec, label: opts[rec - 1], rec: true }] : []
  let n = 1
  opts.forEach((label, i) => { if (i + 1 !== rec) out.push({ n: n++, option: i + 1, label, rec: false }) })
  return out
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>

async function failure(res: Response): Promise<Error> {
  let msg = res.statusText
  try { msg = ((await res.json()) as { error?: string }).error ?? msg } catch { /* not JSON */ }
  return new Error(msg)
}

// The supervisor's conversation as a ButlerApi: read and reply only. Clear and permission
// answers belong to the hub.
export function apiSupervisor(base = '/api', get: Fetch = (i, init) => fetch(i, init)): ButlerApi {
  return {
    async get(_conv, after) {
      const res = await get(`${base}/supervisor?after=${after}`, { cache: 'no-store' })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as ButlerView
    },
    async say(_conv, text, surface) {
      const res = await get(`${base}/supervisor/say`, {
        method: 'POST',
        headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, surface }),
        cache: 'no-store',
      })
      if (!res.ok) throw await failure(res)
      return (await res.json()) as ButlerMsg
    },
    async clear() { throw new Error('the supervisor thread cannot be cleared from Nest') },
    async answer() { throw new Error('the supervisor thread has no permission asks') },
  }
}

// The supervisor's status for the Desk card (item_416). Undefined when the core has no
// supervisor (404).
export function apiSupervisorStatus(base = '/api', get: Fetch = (i, init) => fetch(i, init)): () => Promise<SupervisorFeed | undefined> {
  return async () => {
    const res = await get(`${base}/supervisor/status`, { cache: 'no-store' })
    if (res.status === 404) return undefined
    if (!res.ok) throw await failure(res)
    return (await res.json()) as SupervisorFeed
  }
}
