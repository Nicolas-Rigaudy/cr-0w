import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feed, type Snapshot } from '../data/feed'
import { fixtureSource } from '../data/fixtures'
import { DataContext } from '../data/useData'
import { fixPrompt, landingOf, landText, landWhen, mrPrompt } from '../data/landing'
import { BackgroundTasks, Desk, lastRunOf, openLabel, pushText, runsNote } from './Desk'
import { clock } from '../data/ops'
import { workHref } from './Inbox'
import { workOf } from '../data/work'
import type { WorkItem } from '../data/work'
import type { Agent } from '../data/live'
import type { Mission } from '../data/types'
import { itemRefs, panesOf } from '../data/deskPanes'
import { replyable } from '../data/state'

const snapshot = async (src: ReturnType<typeof fixtureSource>): Promise<Snapshot> => {
  const box: { s?: Snapshot } = {}
  await feed(src, (x) => { box.s = x })()
  return box.s!
}
const at = (w: number, search = '') => {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) <= w, addEventListener() {}, removeEventListener() {} }),
  })
  vi.stubGlobal('location', { search, pathname: '/desk' })
}
const refresh = async () => {}

afterEach(() => { vi.unstubAllGlobals() })

describe('Nest-started sessions (item_188)', () => {
  it('a start replies with its tmux session, which shows on the new agent row', async () => {
    const src = fixtureSource()
    const r = await src.actions.start({ project: 'demo', prompt: 'look at the build' })
    expect(r.tmux).toMatch(/^crow-demo-/)
    expect(r.message).toContain('running in Nest')
    const s = await snapshot(src)
    const a = (s.sections.dispatch?.data as { agents: Array<{ pid: number; tmux?: string }> }).agents.find((x) => x.tmux === r.tmux)
    expect(a).toBeDefined()
  })

  it('shows Terminal on every session, Log on background runs', async () => {
    const src = fixtureSource()
    const r = await src.actions.start({ project: 'demo' })
    const s = await snapshot(src)
    const agents = (s.sections.dispatch?.data as { agents: Array<{ pid: number; tmux?: string; kind: string }> }).agents
    const pid = agents.find((x) => x.tmux === r.tmux)!.pid
    const render = (q: string) => {
      at(1300, q)
      return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
    }
    expect(render(`?pid=${pid}&tab=transcript`)).toContain('>Terminal</button>')
    const kitty = agents.find((x) => x.kind === 'session' && !x.tmux)!.pid
    expect(render(`?pid=${kitty}&tab=transcript`)).toContain('>Terminal</button>')
    const run = agents.find((x) => x.kind === 'run')!.pid
    expect(render(`?pid=${run}&tab=transcript`)).not.toContain('>Terminal</button>')
    expect(render(`?pid=${run}&tab=transcript`)).toContain('>Log</button>')
  })
})

describe('Terminal tab and setup sessions (item_240)', () => {
  it('reads, types into and sizes a session; refuses a background run', async () => {
    const src = fixtureSource()
    const r = await src.actions.start({ project: 'demo' })
    const s = await snapshot(src)
    const agents = (s.sections.dispatch?.data as { agents: Array<{ pid: number; tmux?: string; kind: string }> }).agents
    const pid = agents.find((x) => x.tmux === r.tmux)!.pid
    const scr = await src.actions.screen(pid)
    expect(scr.lines.join('\n')).toContain('demo')
    expect(scr.cursor.shown).toBe(true)
    await expect(src.actions.keys(pid, [{ text: 'hi' }, { key: 'Enter' }])).resolves.toBeTruthy()
    await expect(src.actions.resize(pid, 100, 30)).resolves.toBeTruthy()
    const kitty = agents.find((x) => x.kind === 'session' && !x.tmux)!.pid
    await expect(src.actions.screen(kitty)).resolves.toBeTruthy()
    const run = agents.find((x) => x.kind === 'run')!.pid
    await expect(src.actions.screen(run)).rejects.toMatchObject({ status: 409 })
  })

  it('shows a setup session as waiting on setup, without the attach button', async () => {
    const src = fixtureSource()
    const r = await src.actions.start({ project: 'demo' })
    const s = await snapshot(src)
    const d = s.sections.dispatch!.data as { agents: Array<{ pid: number; tmux?: string; state?: string }> }
    const a = d.agents.find((x) => x.tmux === r.tmux)!
    a.state = 'setup'
    at(1300, `?pid=${a.pid}`)
    const html = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
    expect(html).toContain('waits on setup')
    expect(html).not.toContain('Attach a terminal')
  })

  it('a resume replies like a start when it runs headless', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const id = (s.sections.sessions?.data as { sessions: Array<{ conversation_id: string }> }).sessions[0].conversation_id
    const r = await src.actions.resume(id)
    expect(r.action).toBe('resume')
  })
})

describe('Desk layout C (item_295)', () => {
  const html = async (w = 1300, q = '') => {
    const src = fixtureSource()
    const s = await snapshot(src)
    at(w, q)
    return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
  }

  it('shows four panes with their counts in the titles and no count tiles', async () => {
    const h = await html()
    for (const t of ['Needs you', 'Moving', 'Queued', 'Done', 'Detail']) expect(h).toContain(t)
    expect(h).toMatch(/Needs you<\/span><span class="num">\d+[ <]/)
    expect(h).toMatch(/\d+ · folded ▸/)
    expect(h).not.toContain('done today')
    expect(h).not.toContain('ok rate 7d')
    expect(h).not.toContain('◇ Butler')
    expect(h).not.toContain('aria-label="Ask CR-0W"')
  })

  it('details the picked unit in four tabs with its actions', async () => {
    const h = await html()
    for (const t of ['Overview', 'Transcript', 'Timeline', 'Files']) expect(h).toMatch(new RegExp(`role="tab"[^>]*>${t}</button>`))
    expect(h).toMatch(/aria-selected="true"[^>]*>Transcript/)
    expect(h).toContain("ask ask-q")
    expect(h).toContain('Stop')
  })

  it('offers Done first on an idle session (item_376)', async () => {
    const h = await html(1300, '?pid=7272')
    expect(h).toMatch(/class="btn sm p"[^>]*>Done</)
  })

  it('shows which kind when: session, background run, mission (item_426)', async () => {
    for (const w of [1300, 400]) {
      const h = await html(w)
      expect(h).toContain('<summary>Which kind when</summary>')
      for (const k of ['Session', 'Background run', 'Mission']) expect(h).toContain(`<b>${k}</b>`)
      expect(h).toContain('answered from the Inbox over time')
    }
  })

  it('offers Now and Background, with AFK batch disabled until the core route', async () => {
    const h = await html()
    expect(h).toMatch(/aria-pressed="true"[^>]*>Now</)
    expect(h).toMatch(/>Background</)
    expect(h).toMatch(/disabled=""[^>]*>AFK batch</)
    expect(h).toContain('item_297')
  })

  it('shows one pane at a time on the phone, behind pane tabs', async () => {
    const h = await html(400)
    expect(h).toContain('aria-label="Panes"')
    expect(h).toMatch(/>Needs <span class="num">\d+/)
    expect(h).not.toContain('aria-label="Moving"')
  })

  it('opens Needs you on the phone, or the pane kept in the query, not the pane of the remembered pick', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const run = (s.sections.dispatch!.data as { agents: Array<{ pid: number; kind: string }> }).agents.find((a) => a.kind === 'run')!.pid
    vi.stubGlobal('localStorage', { getItem: () => String(run), setItem() {} })
    const tabOn = (q: string) => {
      at(400, q)
      const h = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
      return /class="seg on"[^>]*>(\w+)/.exec(h)?.[1]
    }
    expect(tabOn('')).toBe('Needs')
    expect(tabOn('?pane=moving')).toBe('Moving')
    expect(tabOn('?pane=done')).toBe('Done')
  })

  it('marks every row with its kind icon and word, with a legend, laptop and phone (item_446)', async () => {
    for (const w of [1300, 400]) {
      const h = await html(w)
      expect(h).toContain('<div class="klegend" aria-label="Kinds">')
      expect(h.match(/class="klegend"/g)).toHaveLength(1)
      for (const [k, word] of [['session', 'Session'], ['run', 'Run'], ['mission', 'Mission'], ['pipeline', 'Pipeline']]) {
        expect(h).toContain(`<span class="kc k-${k}" aria-hidden="true">`)
        expect(h).toMatch(new RegExp(`class="kc k-${k}" aria-hidden="true">.*?</span>${word}</span>`))
      }
      // MR rows (review and pipeline) carry the Pipeline box, never the old dot.
      expect(h).not.toContain('class="kc k-mr"')
      expect(h).not.toContain('<i class="dot">')
      expect(h.match(/class="kc k-pipeline"/g)!.length).toBeGreaterThan(1)
      expect(h).toContain('<span class="kw k-pipeline">Pipeline</span>')
      // The state cell is a plain dot (or a theme's text tag): the kind icon is in the box only.
      expect(h).toMatch(/<span class="ki [^>]*><\/span>/)
      expect(h).not.toMatch(/<span class="ki [^>]*><svg/)
    }
    const h = await html(1300, '?pane=moving')
    for (const k of ['session', 'run']) expect(h).toMatch(new RegExp(`<span class="kw k-${k}">${k === 'run' ? 'Run' : 'Session'}</span>`))
  })

  it('opens the detail as its own page on the phone, with a back button', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const pid = (s.sections.dispatch!.data as { agents: Array<{ pid: number }> }).agents[0].pid
    at(400, `?pid=${pid}`)
    const h = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
    expect(h).toContain('class="mback"')
    expect(h).toContain('Overview')
  })
})

describe('Dismiss a failed run', () => {
  it('offers Dismiss next to Retry on a failed run and posts it', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    at(1300, '?unit=run:0ff1ce01')
    const h = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
    expect(h).toMatch(/>Retry<\/button>.*>Dismiss<\/button>/s)
    const r = await src.actions.dismissRun('0ff1ce01')
    expect(r.message).toBe('dismissed 0ff1ce01')
    await expect(src.actions.dismissRun('nope')).rejects.toMatchObject({ status: 404 })
  })
})

describe('Budget ends (item_486)', () => {
  const page = (src: ReturnType<typeof fixtureSource>, s: Snapshot, unit: string) => {
    at(1300, `?unit=${unit}`)
    return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
  }
  const buttons = (h: string) => [...h.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1])
  const row = (h: string, title: string) => h.split('<button').find((x) => x.includes('mrow unit') && x.includes(`<b>${title}</b>`)) ?? ''

  it('work cut before it delivered waits in Blocked with Continue and Cancel, no FAIL and no Retry (AC2)', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const p = panesOf(workOf(s.sections.work), [], [])
    expect(p.blocked.map((x) => x.id)).toEqual(expect.arrayContaining(['run:b0a7c0d5', 'mission:20261109-build-export-page']))
    for (const [unit, title] of [['run:b0a7c0d5', 'usage chart'], ['mission:20261109-build-export-page', 'Add the export page']]) {
      const h = page(src, s, unit)
      expect(buttons(h)).toEqual(expect.arrayContaining(['Continue', 'Cancel']))
      expect(buttons(h)).not.toContain('Retry')
      expect(row(h, title)).toContain('paused: budget')
      expect(row(h, title)).toContain('PAUS')
      expect(row(h, title)).not.toContain('FAIL')
    }
  })

  it('Continue resumes the run and queues the mission; other work refuses', async () => {
    const src = fixtureSource()
    await src.actions.continueRun('b0a7c0d5')
    await src.actions.missionContinue('20261109-build-export-page')
    const s = await snapshot(src)
    expect(workOf(s.sections.work)!.find((w) => w.title === 'usage chart')!.state).toBe('working')
    expect(s.missions.find((m) => m.id === '20261109-build-export-page')!.state).toBe('queued')
    await expect(src.actions.continueRun('0ff1ce01')).rejects.toMatchObject({ status: 409 })
    await expect(src.actions.missionContinue('20261109-build-export-page')).rejects.toMatchObject({ status: 409 })
  })

  it('a linked mission whose last run was cut continues that run', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const id = '20261109-build-fix-the-flaky-test'
    const work = workOf(s.sections.work)!.filter((w) => w.id !== 'run:a1b2c3d4').map((w) => (w.id === `mission:${id}` ? { ...w, state: 'paused' as const, why: 'run: paused: budget' }
      : w.id === 'run:b0a7c0d5' ? { ...w, mission: id } : w))
    const h = page(src, { ...s, sections: { ...s.sections, work: { ...s.sections.work!, data: work } } } as Snapshot, `mission:${id}`)
    expect(buttons(h)).toContain('Continue')
  })

  it('a run that delivered then crossed its budget is done, with the spend in amber (AC1)', async () => {
    const src = fixtureSource()
    const h = page(src, await snapshot(src), 'mission:20261109-research-docs')
    expect(row(h, 'Docs')).toContain('<span class="c-n">over budget $5.02 of $5</span>')
    expect(row(h, 'Docs')).toContain('mrow unit done')
  })

  it('the row drops a bare report vN next to the budget end, and only there', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const over = 'over budget $5.02 of $5'
    const html = (o: Partial<WorkItem>) => {
      const data = workOf(s.sections.work)!.map((w) => (w.title === 'Docs' ? { ...w, ...o } : w))
      return page(src, { ...s, sections: { ...s.sections, work: { ...s.sections.work!, data } } } as Snapshot, 'mission:20261109-research-docs&tab=overview')
    }
    const both = html({ why: 'report v12', over_budget: over })
    expect(row(both, 'Docs')).not.toContain('report v12')
    expect(row(both, 'Docs')).toContain(over)
    expect(both.includes('<div class="why">report v12</div>')).toBe(true)
    const other = row(html({ why: 'report v1 did not parse', over_budget: over }), 'Docs')
    expect(other).toContain('report v1 did not parse')
    expect(other).toContain(over)
    expect(row(html({ why: 'report v1', over_budget: undefined }), 'Docs')).toContain('report v1')
  })

  it('the phone row says over $X of $Y; the detail keeps the full text', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const phone = (search: string) => {
      at(390, search)
      return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
    }
    expect(row(phone('?pane=done'), 'Docs')).toContain('<span class="c-n">over $5.02 of $5</span>')
    expect(phone('?mission=20261109-research-docs&tab=overview')).toContain('over budget $5.02 of $5')
  })

  it('a failed run keeps FAIL and Retry (AC3)', async () => {
    const src = fixtureSource()
    const h = page(src, await snapshot(src), 'run:0ff1ce01')
    expect(row(h, 'night job')).toContain('FAIL')
    expect(buttons(h)).toContain('Retry')
    expect(buttons(h)).not.toContain('Continue')
  })
})

describe('One ask per finished run (item_391, item_499)', () => {
  const runOf = (s: Snapshot, ref: string) => workOf(s.sections.work)!.find((w) => w.id === `run:${ref}`)!
  const page = (src: ReturnType<typeof fixtureSource>, s: Snapshot, unit: string) => {
    at(1300, `?unit=run:${unit}`)
    return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
  }
  const buttons = (h: string) => [...h.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1])

  it('a personal run offers Land on main and Keep on branch, never Push (AC1)', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const h = page(src, s, 'b0a7c0d1')
    expect(h).toContain('Ready to land: 2 commits on item-457-inbox')
    expect(buttons(h)).toEqual(expect.arrayContaining(['Land on main', 'Keep on branch']))
    expect(buttons(h)).not.toContain('Push')
    expect(buttons(h)).not.toContain('Keep local')
  })

  it('the confirm sheet lists every commit that reaches main, other main work included (AC1)', async () => {
    const s = await snapshot(fixtureSource())
    const t = landText(runOf(s, 'b0a7c0d1'))
    expect(t.lead).toBe('Land item-457-inbox of cr-0w on main, local and remote.')
    expect(t.quote!.split('\n')).toHaveLength(3)
    expect(t.quote).toContain('c7d8e9f chg[MD]: notes from main not pushed yet')
    expect(t.note).toBe('1 of these is another commit of the branch or of local main. It goes too.')
  })

  it('one Land turns the row done and leaves no second ask (AC2)', async () => {
    const src = fixtureSource()
    const r = await src.actions.landRun('b0a7c0d1')
    expect(r.message).toBe('landing item-457-inbox on main')
    const after = runOf(await snapshot(src), 'b0a7c0d1')
    expect(after).toMatchObject({ state: 'done', why: 'run done, landed on main' })
    expect(after.land).toBeUndefined()
    expect(after.push).toBeUndefined()
    await expect(src.actions.landRun('b0a7c0d3')).rejects.toMatchObject({ status: 403 })
    await expect(src.actions.landRun('nope')).rejects.toMatchObject({ status: 404 })
  })

  it.each([
    ['queued', 'Land tapped, it waits behind Inbox fix. It lands by itself', 'Keep on branch'],
    ['unclear', 'Cannot land from here: its commits are on several branches: one, two', 'Dismiss'],
  ] as const)('a %s landing says why and offers no Land (item_550)', async (state, why, act) => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const w = runOf(s, 'b0a7c0d1')
    Object.assign(w, { why, land: { ...w.land!, state, reason: 'r' } })
    const h = page(src, s, 'b0a7c0d1')
    expect(h).toContain(why)
    expect(buttons(h)).toContain(act)
    expect(buttons(h)).not.toContain('Land on main')
    expect(buttons(h)).not.toContain('Retry landing')
    expect(buttons(h)).not.toContain('Landing…')
  })

  it('a run that lands by itself waits in Queued, with its transcript and Keep on branch (item_552)', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const w = runOf(s, 'b0a7c0d1')
    Object.assign(w, { state: 'queued', why: '2 commits on b will land by themselves', land: { ...w.land!, state: 'queued', auto: true } })
    const h = page(src, s, 'b0a7c0d1')
    expect(h).toContain('will land by themselves')
    expect(buttons(h)).toContain('Keep on branch')
    expect(buttons(h)).not.toContain('Land on main')
  })

  it('a stopped landing names step and reason, offers Retry landing, Fix in a session, Keep on branch (AC3)', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const h = page(src, s, 'b0a7c0d2')
    expect(h).toContain('Landing stopped at check: go test ./internal/agenda failed')
    expect(buttons(h)).toEqual(expect.arrayContaining(['Retry landing', 'Fix in a session', 'Keep on branch']))
    const w = runOf(s, 'b0a7c0d2')
    expect(landText(w).target).toContainEqual(['stopped', 'go test ./internal/agenda failed'])
    expect(fixPrompt(w)).toContain('/src/nest.wt/item-458-agenda')
    expect(fixPrompt(w)).toContain('stopped at check: go test ./internal/agenda failed')
    await src.actions.dismissRun('b0a7c0d2')
    expect(runOf(await snapshot(src), 'b0a7c0d2')).toMatchObject({ state: 'done', why: 'kept on item-458-agenda' })
  })

  it('a landing in progress shows Landing… and no Keep on branch', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const w = s.sections.work!.data as WorkItem[]
    const i = w.findIndex((x) => x.id === 'run:b0a7c0d1')
    w[i] = { ...w[i], land: { ...w[i].land!, state: 'landing', step: 'check', since: new Date(s.now.getTime() - 84_000).toISOString() } }
    const h = page(src, s, 'b0a7c0d1')
    expect(h.match(/check · 1:24/g)).toHaveLength(2) // the row and the detail (item_543)
    expect(buttons(h)).toContain('Landing…')
    expect(buttons(h)).not.toContain('Keep on branch')
  })

  it('a mission shows the landing of its run; a core that sends no start shows the step alone (item_543)', async () => {
    const w = runOf(await snapshot(fixtureSource()), 'b0a7c0d1')
    const land = { ...w.land!, state: 'landing' as const, step: 'push' }
    expect(landingOf(w)).toBeUndefined()
    expect(landingOf({ ...w, land: undefined, attempts: [{ run: 'r', cold: true, land }] })).toBe(land)
    expect(landWhen(land, 0)).toBe('push')
  })

  it('a work run offers Push and Keep local, then Open MR once pushed (AC5)', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const pushed = page(src, s, 'b0a7c0d3')
    expect(buttons(pushed)).toEqual(expect.arrayContaining(['Push', 'Keep local']))
    expect(buttons(pushed)).not.toContain('Land on main')
    const t = pushText(runOf(s, 'b0a7c0d3'))
    expect(t.quote).toBe('e4f5a6b fix[PY]: raise the timeout')
    const mr = page(src, s, 'b0a7c0d4')
    expect(mr).toContain('2 commits pushed on fix-retry, no MR yet')
    expect(buttons(mr)).toContain('Open MR')
    expect(mrPrompt(runOf(s, 'b0a7c0d4'))).toBe('/mr Open the MR for branch fix-retry in the worktree /src/lambda.wt/fix-retry.')
    expect(mrPrompt({ ...runOf(s, 'b0a7c0d4'), open_mr: { branch: 'main' } })).toContain('Move its commits to a new branch')
    const r = await src.actions.pushRun('b0a7c0d3')
    expect(r.message).toBe('pushed fix-timeout to origin')
  })

  it('every needs run row has a main action (AC6)', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    for (const w of workOf(s.sections.work)!.filter((x) => x.kind === 'run' && x.state === 'needs')) {
      const h = page(src, s, w.source.ref)
      const main = /<button[^>]*class="btn[^"]*\bp\b[^"]*"[^>]*>([^<]+)<\/button>/.exec(h)
      expect(main, w.id).not.toBeNull()
    }
  })

  it('Open on a waiting run selects the run in Desk (AC7)', async () => {
    const s = await snapshot(fixtureSource())
    expect(workHref(runOf(s, 'b0a7c0d1'))).toBe('/desk?unit=run%3Ab0a7c0d1')
    expect(workHref(runOf(s, 'b0a7c0d4'))).toBe('/desk?unit=run%3Ab0a7c0d4')
  })
})

describe('Needs you MR line (item_312)', () => {
  it('shows one MR line linking to the MRs screen, laptop and phone', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    for (const w of [1300, 390]) {
      at(w, '')
      const html = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
      // !231 belongs to no mission: it stays in the line.
      expect(html).toMatch(/1 MR need you</)
      expect(html).toMatch(/href="\/mrs\?mr=231&amp;tab=review"/)
      expect(html).not.toContain('Open MR')
    }
  })

  it('folds a mission MR under its mission, laptop and phone', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    for (const w of [1300, 390]) {
      at(w, '')
      const html = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
      // #12 belongs to a live mission: it sits under the mission row, tagged by its threads,
      // and stays out of the MR line (item_472).
      expect(html).not.toMatch(/mr=12&amp;tab=threads/)
      if (w > 900) expect(html).toMatch(/class="mrow unit needs child"><span class="kc k-pipeline"[^]*?data-tag="THRD"/)
      expect(html).not.toContain('Open MR')
    }
  })
})

describe('Run rows say what the run is about (item_452)', () => {
  it('shows the end state on the row sub line', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    at(1300, '')
    const h = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
    expect(h).toContain('Nightly build passes on the clean checkout')
  })

  it('names every item a prompt mentions once', () => {
    expect(itemRefs('Build item_452, then item_297 and item_452; see req_070')).toEqual(['item_452', 'item_297', 'req_070'])
    expect(itemRefs(undefined)).toEqual([])
  })

  it('Open mission targets a run, or nothing when the mission has none', () => {
    const w = (id: string, kind: WorkItem['kind'], since: string, mission = 'm1'): WorkItem =>
      ({ id: `${kind}:${id}`, kind, project: 'p', state: 'done', title: id, since, mission, source: { section: 'dispatch', ref: id } })
    const own = { id: 'm1', runs: [{ run: 'r-own' }] } as unknown as Mission
    const linked = { id: 'm1', runs: [] } as unknown as Mission
    expect(lastRunOf(own, w('x', 'mission', ''), [])).toBe('r-own')
    expect(lastRunOf(linked, w('r1', 'run', ''), [])).toBe('r1')
    expect(lastRunOf(linked, w('m1', 'mission', ''), [w('r1', 'run', '2026-01-01'), w('r2', 'run', '2026-01-02'), w('r3', 'run', '2026-01-03', 'm2')])).toBe('r2')
    expect(lastRunOf(linked, w('m1', 'mission', ''), null)).toBeUndefined()
  })
})

describe('mission links and the failed badge (item_292)', () => {
  const render = async (q: string, w = 1300) => {
    const src = fixtureSource()
    const s = await snapshot(src)
    at(w, q)
    return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
  }
  const rows = (html: string) => (html.match(/class="mrow [^"]*"/g) ?? []).length

  it('?failed=1 lists only the failed rows, with Show all', async () => {
    const all = await render('')
    const html = await render('?failed=1')
    expect(rows(html)).toBeLessThan(rows(all))
    expect(html).toContain('2 failed · <button type="button" class="lnk">Show all</button>')
    expect(html).toContain('0ff1ce01')
    expect(html).not.toContain('Fix the flaky test')
    expect(all).not.toContain('>Show all<')
  })

  it('?mission=<id> opens that mission on laptop and phone', async () => {
    for (const w of [1300, 390]) {
      const html = await render('?mission=20261109-build-inbox-filters', w)
      // The mission's own row and detail, not the first Needs you row (the failed run).
      expect(html).toContain('aria-label="Chat with Inbox filters"')
      expect(html).not.toContain('aria-label="night job"')
    }
  })
})

describe('Main pipeline rows (item_456)', () => {
  it('opens the pipeline page, an MR row opens the MR', () => {
    const w = (section: WorkItem['source']['section']): WorkItem =>
      ({ id: 'mr:u', kind: 'mr', project: 'cr-0w', state: 'failed', title: 'main pipeline', why: 'main pipeline failed: pytest', source: { section, ref: 'u' } })
    expect(openLabel(w('pipelines'))).toBe('Open pipeline')
    expect(openLabel(w('mrs'))).toBe('Open MR')
  })
})

describe('ended run transcript (item_318)', () => {
  it('shows a finished run transcript read only, with no reply', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const fin = (s.sections.dispatch?.data as { finished?: Array<{ run_id: string }> }).finished ?? []
    expect(fin.length).toBeGreaterThan(0)
    const id = fin[0].run_id
    at(1300, `?unit=${encodeURIComponent(`run:${id}`)}&tab=transcript`)
    const h = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
    expect(h).not.toContain('This run has ended. Its commits stay')
    expect(h).toContain('A run takes no messages')
    expect(h).toMatch(/<textarea[^>]*disabled/)
  })
})

describe('reply to a mission with no row (item_461)', () => {
  // The inbox-filters mission has a Desk row; each case rewrites its state.
  const ID = '20261109-build-inbox-filters'
  const source = async (patch: Partial<Mission>, keepRows = false) => {
    const base = fixtureSource()
    const missions = (await base.missions()).map((m) => (m.id === ID ? { ...m, ...patch } : m))
    const inbox = (await base.inbox()).filter((r) => keepRows || r.mission !== ID)
    return fixtureSource(missions, inbox)
  }
  const render = async (src: ReturnType<typeof fixtureSource>) => {
    const s = await snapshot(src)
    at(1300, `?mission=${ID}&tab=overview`)
    return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
  }

  it('a failed mission shows an answer box; a mission with an open row keeps its own ask', async () => {
    const failed = await render(await source({ state: 'failed' }))
    expect(failed).toContain('Reply to the mission')
    expect(failed).toContain('>Send answer</button>')
    const waiting = await render(await source({}, true))
    expect(waiting).toContain('waits on you')
    expect(waiting).not.toContain('>Send answer</button>')
  })

  it('a mission parked on a report that did not parse shows the incident and the box', async () => {
    const html = await render(await source({ state: 'waiting', incident: 'report.v1.md did not parse: json: unknown field "colour". Files: report.v1.md' }))
    expect(html).toContain('report.v1.md did not parse')
    expect(html).toContain('>Send answer</button>')
  })

  it('a done mission shows the box only once it asked a question', async () => {
    const m = (await fixtureSource().missions()).find((x) => x.id === ID)!
    const done = { ...m, state: 'done' as const }
    expect(replyable(done, [], 0)).toBe(false)
    expect(replyable(done, [], 1)).toBe(true)
    expect(replyable({ ...done, state: 'running' }, [], 1)).toBe(false)
  })

  it('the answer reaches the mission: it is queued with the words', async () => {
    const src = await source({ state: 'failed' })
    await src.actions.missionReply(ID, 'retry with the new token', 1)
    expect((await src.mission(ID))?.state).toBe('queued')
    expect((globalThis as { nestLastAnswer?: unknown }).nestLastAnswer).toEqual({ item: `reply:${ID}`, verb: 'msg', text: 'retry with the new token' })
    await expect(src.actions.missionReply(ID, 'again', 1)).rejects.toThrow(/queued/)
    await expect(fixtureSource().actions.missionReply(ID, 'x', 1)).rejects.toThrow(/answer that row/)
  })
})

describe('permission prompts reach the owner with Allow (item_462)', () => {
  const html = async (w: number, q = '') => {
    const src = fixtureSource()
    const s = await snapshot(src)
    at(w, q)
    return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
  }

  it.each([1300, 390])('a work push names its command on the Needs you row at %ipx', async (w) => {
    const h = await html(w)
    expect(h).toContain('asks Bash: git push -u origin fix-timeout')
  })

  it('puts Allow on the unit footer and Allow once in the chat card', async () => {
    const over = await html(1300, '?pid=5252&tab=overview')
    expect(over).toMatch(/class="btn sm p"[^>]*>Allow</)
    expect(over).not.toContain('Open in approvals')
    const chat = await html(1300, '?pid=5252')
    expect(chat).toMatch(/class="btn p"[^>]*>Allow once</)
    expect(chat).toContain('Allow asks again on this exact text')
  })

  it('allows a work approval only on its exact text', async () => {
    const src = fixtureSource()
    const pr = { id: 'p-push', detail: 'git push -u origin fix-timeout' }
    await expect(src.actions.answer(5252, pr.id, 'allow')).rejects.toThrow(/exact text/)
    await expect(src.actions.answer(5252, pr.id, 'allow', 'git push --force')).rejects.toThrow(/exact text/)
    await expect(src.actions.answer(5252, pr.id, 'allow', pr.detail)).resolves.toMatchObject({ action: 'answer' })
  })
})

describe('Detail header (item_503)', () => {
  const head = async (q: string, w = 1300) => {
    const src = fixtureSource()
    const s = await snapshot(src)
    at(w, q)
    const h = renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
    return h.slice(h.indexOf('class="dhead"'), h.indexOf('role="tab"', h.indexOf('class="dhead"')))
  }

  it('names the project, account, path and start of the unit, laptop and phone (AC3)', async () => {
    for (const w of [1300, 400]) {
      const h = await head('?pid=6161', w)
      expect(h).toMatch(/class="m-project"[^>]*>website</)
      expect(h).toMatch(/class="m-account"[^>]*>main</)
      expect(h).toMatch(/class="m-path"[^>]*>\/src\/website</)
      expect(h).toMatch(/class="m-started"[^>]*>started 14:02</)
      expect(h).toContain('waits on you')
      expect(h).toContain('last move')
    }
  })

  it('shows the context use of a session that reports it, and none otherwise (AC2)', async () => {
    expect(await head('?pid=6161')).toContain('aria-valuenow="38"')
    expect(await head('?pid=7171')).not.toContain('role="progressbar"')
  })

  it('has no activity strip on a unit without a live session', async () => {
    const h = await head('?unit=run%3Ab0a7c0d1')
    expect(h).toContain('class="dplanet"')
    expect(h).not.toContain('class="dstrip"')
  })
})

describe('The run list is slow (item_551)', () => {
  const RAW = 'crow-runs: timed out after 20s'
  const render = (src: ReturnType<typeof fixtureSource>, s: Snapshot, width: number) => {
    at(width)
    return renderToStaticMarkup(<DataContext.Provider value={src}><Desk snap={s} refresh={refresh} /></DataContext.Provider>)
  }

  it('keeps the rows and says how old they are, on laptop and phone', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const old = s.sections.dispatch!
    const stale = { ...s, sections: { ...s.sections, dispatch: { ...old, stale: true, error: RAW } } }
    for (const width of [1300, 390]) {
      const rows = (h: string) => h.match(/class="mrow/g)?.length ?? 0
      const h = render(src, stale, width)
      expect(h).toContain(`Updating, runs as of ${clock(old.updated_at!)}`)
      expect(h).not.toContain('timed out')
      expect(rows(h)).toBe(rows(render(src, s, width)))
      expect(rows(h)).toBeGreaterThan(0)
      expect(render(src, s, width)).not.toContain('Updating, runs')
    }
  })

  it('never shows 0 while the runs never loaded', async () => {
    const src = fixtureSource()
    const s = await snapshot(src)
    const none = { data: [], stale: true, error: RAW, updated_at: null }
    const empty = { ...s, missions: [], inbox: [], sections: { ...s.sections, dispatch: none, work: { ...none }, sessions: { ...none } } }
    for (const width of [1300, 390]) {
      const h = render(src, empty, width)
      expect(h).toContain('Loading runs')
      expect(h).not.toMatch(/class="(?:num|n)">0\b/)
      expect(h).not.toMatch(/Nothing (?:runs|blocked|waits)/)
      expect(h).not.toContain('timed out')
    }
  })

  it('says nothing when the runs are current or their brick is off', () => {
    expect(runsNote({ data: {}, stale: false, updated_at: '2026-12-23T10:33:00+01:00' })).toBeNull()
    expect(runsNote({ data: null, stale: true, off: true, updated_at: null })).toBeNull()
  })
})

describe('Background tasks of a session (item_475)', () => {
  it('lists kind, label and running time, and nothing without a task', async () => {
    const s = await snapshot(fixtureSource())
    const agents = (s.sections.dispatch?.data as { agents: Agent[] }).agents
    const html = (pid: number) => renderToStaticMarkup(<BackgroundTasks a={agents.find((a) => a.pid === pid)!} now={s.now} />)
    expect(html(4242)).toMatch(/agent<\/span><span class="f1">Review the live actions diff<\/span><span class="num">8m/)
    expect(html(4242)).toMatch(/command<\/span><span class="f1">Run the Go tests<\/span><span class="num">3m/)
    expect(html(5151)).toBe('')
  })
})
