// Brief card (item_365): the prepared brief ritual, the run receipts since the owner last
// closed it ("since you were away") and today's daily draft. Core: GET /api/brief,
// POST /api/brief/done, PUT /api/rituals/{name}, POST /api/rituals/{name}/approve.

export interface RitualDoc {
  name: string
  path: string
  at: string
  status: string // draft | approved | posted
  title: string
  text: string
}

export interface Receipt {
  job: string
  result: string // ok | failed | skipped | missed
  started?: string
  ended: string
  summary?: string
}

export interface BriefCard {
  brief: RitualDoc | null
  daily: RitualDoc | null
  away: Receipt[]
  since: string
  done: string
  show: boolean
}

export interface BriefApi {
  get(): Promise<BriefCard>
  done(at: string): Promise<void>
  save(name: string, text: string): Promise<void>
  approve(name: string): Promise<{ ok: boolean; message?: string }>
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>

async function fail(res: Response): Promise<Error> {
  try {
    const b = (await res.json()) as { error?: string; message?: string }
    return new Error(b.error ?? b.message ?? res.statusText)
  } catch {
    return new Error(res.statusText)
  }
}

export function apiBrief(base = '/api', get: Fetch = (i, init) => fetch(i, init)): BriefApi {
  const send = async <T>(path: string, method: string, body?: unknown): Promise<T> => {
    const res = await get(`${base}${path}`, {
      method,
      headers: { 'X-Crow': '1', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
    if (!res.ok) throw await fail(res)
    return (await res.json()) as T
  }
  const id = encodeURIComponent
  return {
    get: async () => {
      const res = await get(`${base}/brief`, { cache: 'no-store' })
      if (!res.ok) throw await fail(res)
      return (await res.json()) as BriefCard
    },
    done: async (at) => { await send('/brief/done', 'POST', { at }) },
    save: async (name, text) => { await send(`/rituals/${id(name)}`, 'PUT', { text }) },
    approve: (name) => send(`/rituals/${id(name)}/approve`, 'POST'),
  }
}

// What the away line says: counts by result, failures first.
export function awayCounts(away: Receipt[]): { ok: number; failed: number; other: number } {
  let ok = 0, failed = 0, other = 0
  for (const r of away) {
    if (r.result === 'ok') ok++
    else if (r.result === 'failed') failed++
    else other++
  }
  return { ok, failed, other }
}

// The droid's opening line on the sheet.
export function awayLine(c: BriefCard): string {
  const n = awayCounts(c.away)
  if (!c.away.length) return 'Nothing ran while you were away.'
  const parts = [`${c.away.length} run${c.away.length > 1 ? 's' : ''} while you were away`]
  if (n.failed) parts.push(`${n.failed} failed`)
  if (n.other) parts.push(`${n.other} skipped`)
  return parts.join(', ') + '.'
}

// Fixture: a brief from this morning, a daily draft and a night of receipts.
export function fixtureBrief(now: Date): BriefApi {
  const day = now.toISOString().slice(0, 10)
  const at = (h: number, m = 0) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, m)).toISOString()
  const card: BriefCard = {
    brief: {
      name: 'brief', path: `/vault/CR-0W/Rituals/${day} brief.md`, at: at(6, 30), status: 'draft', title: 'Brief: Tuesday',
      text: '# Brief: Tuesday\n\n## Needs you\n- **!263 deletion protection:** approved, 2 threads open, pipeline red. First.\n- **!257 driver sign-in:** waiting on your review.\n- **Failing tests on main:** 2 suites red since yesterday.\n\n## Today\n- 10:00 sprint review\n- 11:30 daily\n\n## Open threads\n- Naval reply ready to send.\n- Paul\'s retest of 4 bugs, 15 days.\n',
    },
    daily: {
      name: 'daily', path: `/vault/CR-0W/Rituals/${day} daily.md`, at: at(7), status: 'draft', title: 'Daily',
      text: '**Hier**\n- Revue de !257, 6 commentaires.\n- Rituels préparés sur timer.\n\n**Aujourd\'hui**\n- Fin de !263.\n- Carte brief dans Nest.\n',
    },
    away: [
      { job: 'ritual-daily', result: 'ok', ended: at(7, 2), summary: 'daily: draft ready' },
      { job: 'ritual-brief', result: 'ok', ended: at(6, 31), summary: 'brief: Brief: Tuesday' },
      { job: 'crow-retro', result: 'failed', ended: at(3, 10), summary: 'no account free' },
      { job: 'vault-sweep', result: 'ok', ended: at(2), summary: '12 notes filed' },
    ],
    since: at(-6),
    done: '',
    show: true,
  }
  return {
    get: async () => structuredClone(card),
    done: async (a) => { card.done = a; card.show = false; card.since = new Date().toISOString(); card.away = [] },
    save: async (name, text) => {
      const d = name === 'daily' ? card.daily : null
      if (!d || d.status !== 'draft') throw new Error(`${name} is not a draft`)
      d.text = text
    },
    approve: async (name) => {
      const d = name === 'daily' ? card.daily : null
      if (!d || d.status !== 'draft') throw new Error(`${name} is not a draft`)
      d.status = 'approved'
      return { ok: true }
    },
  }
}
