// Headless check of an AFK decision in the Inbox (item_549): the detail shows the question, its
// context, the options and the recommendation, never the answers log; the fuller document opens.
// Then a decision is added above it: before the click, and while the row is open.
// The api adapter runs on the recorded core replies, with one AFK row added.
// Usage: SHOTS_PORT=4397 OUT=dir [THEME=gundam:dark] [NEST_DIR=other checkout] node scripts/inbox-afk-check.mjs
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4397
const OUT = process.env.OUT
const base = `http://localhost:${PORT}`
const API = new URL('../../../logics/specs/core_contract/fixtures/api/', import.meta.url)
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }

const ID = 'afk:2026-12-23:cr-0w:12'
const Q = 'Turn off the unused skills and connectors in cr-0w?'
const DOC = '505/proposed-list.md'
const row = { id: ID, mission: '', kind: 'afk', project: 'cr-0w', type: 'choice', source: 'afk', version: 0, file: 'decisions-2026-12-23.md',
  ask: Q, verbs: ['pick'], blocking: true, artifacts: [DOC], state: 'open', created: new Date().toISOString(), answered: null }
const view = {
  decision: { id: ID, date: '2026-12-23', project: 'cr-0w', q: Q, recommend: 'Accept the list', doc: DOC, state: 'open',
    context: 'Every session loads the description of each skill and connector. Measured over 30 days:\n\n- **41 skills** were never called\n- **6 connectors** were never called\n\n| Part | Unused | Tokens per session |\n| --- | --- | --- |\n| Skills | 41 | 9,100 |\n| Connectors | 6 | 2,300 |\n\nTurning one back on takes one line in the settings.' },
  question: { id: 'q1', text: Q, blocking: true, recommended: '1', choices: [
    { id: '1', label: 'Accept the list', note: 'Skills and connectors go, 11,400 tokens saved per session.' },
    { id: '2', label: 'Skills only', note: 'Connectors stay, 9,100 tokens saved.' },
    { id: '3', label: 'Change it', note: 'Say in the note what to keep.' }] },
}
const reply = (route, body, type = 'application/json') => route.fulfill({ status: 200, contentType: type, body })
// The list core holds: the question under ID, and what an answer recorded.
const other = (q) => ({ decision: { ...view.decision, q, context: '', doc: undefined }, question: { ...view.question, text: q, choices: [{ id: '1', label: `Yes to ${q}` }, { id: '2', label: `No to ${q}` }] } })
const apiOf = (core) => (route) => {
  const u = new URL(route.request().url())
  const p = decodeURIComponent(u.pathname)
  const now = core.q === Q ? view : other(core.q)
  if (p === `/api/decisions/${ID}/answer`) {
    const b = JSON.parse(route.request().postData())
    if (b.question !== undefined && b.question !== core.q) return route.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"This row now holds another question. Nothing was recorded."}' })
    core.recorded.push(core.q)
    return reply(route, '{}')
  }
  if (p === `/api/decisions/${ID}`) return reply(route, JSON.stringify(now))
  if (p === `/api/doc/${ID}`) return u.searchParams.get('path') === DOC
    ? reply(route, '# Proposed list\n\n- skill one\n- skill two', 'text/markdown')
    : reply(route, '## Answers from Nest\n- 2026-12-22T18:52:45+01:00 [afk:2026-12-23:cr-0w:1] picked "Yes": Old?', 'text/markdown')
  const f = new URL(`${p.slice('/api/'.length).replaceAll('/', '-')}.json`, API)
  if (!p.startsWith('/api/state') || !existsSync(f)) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"none"}' })
  const d = JSON.parse(readFileSync(f, 'utf8'))
  if (p === '/api/state/inbox') d.data = [{ ...row, ask: core.q }]
  return reply(route, JSON.stringify(d))
}

const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: process.env.NEST_DIR || new URL('..', import.meta.url).pathname, detached: true, env: { ...process.env, VITE_NEST_SOURCE: 'api' } })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const [THEME, MODE = ''] = (process.env.THEME || 'gundam:dark').split(':')
let browser
try {
  browser = await chromium.launch()
  await Promise.all([['laptop', 1440, 900], ['phone', 368, 812]].map(async ([tag, width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    const core = { q: Q, recorded: [] }
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route((u) => u.pathname.startsWith('/api/'), apiOf(core))
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
    await page.goto(`${base}/inbox?item=${encodeURIComponent(ID)}`, { waitUntil: 'load' })
    const pane = page.locator('.read').first()
    await pane.getByText('Skills only').first().waitFor({ timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(OUT ? 4000 : 1200) // shots wait for the boot animation
    if (OUT) await page.screenshot({ path: `${OUT}/inbox-afk-${tag}.png` })
    const text = await pane.innerText().catch(() => '')
    check(`${tag}: the question`, text.includes(Q))
    check(`${tag}: the context list and table`, await pane.locator('li', { hasText: '41 skills' }).count() === 1 && await pane.locator('td', { hasText: '9,100' }).count() === 1)
    check(`${tag}: every option note`, view.question.choices.every((c) => text.includes(c.note)))
    check(`${tag}: the recommendation`, /recommended/i.test(text))
    // Nothing in the pane, wide tables aside, may run past the screen.
    const wide = await pane.evaluate((el, w) => [...el.querySelectorAll('*')].filter((x) => !x.closest('.tw table') && x.getBoundingClientRect().right > w + 1)
      .map((x) => `${x.tagName}.${x.className} ${Math.round(x.getBoundingClientRect().right)}`).slice(0, 6), width)
    check(`${tag}: fits the width`, !wide.length, wide.join(' | '))
    check(`${tag}: no answers log`, !text.includes('Answers from Nest'))
    const open = pane.getByRole('button', { name: 'Open proposed-list.md' })
    if (await open.count()) await open.click()
    check(`${tag}: the document opens`, await pane.getByText('skill two').waitFor({ timeout: 5000 }).then(() => true, () => false))
    if (OUT) { await pane.getByText('skill two').scrollIntoViewIfNeeded().catch(() => {}); await page.screenshot({ path: `${OUT}/inbox-afk-${tag}-doc.png` }) }
    // The list moves with the row open and no click.
    core.q = 'Third one?'
    check(`${tag}: an open row follows the list`, await pane.getByText('Yes to Third one?').waitFor({ timeout: 40000 }).then(() => true, () => false))
    check(`${tag}: the reader says the list moved`, await pane.getByText('Read it before you answer').isVisible())
    check(`${tag}: the document of the old question closes`, await pane.getByText('skill two').count() === 0)
    if (OUT) await page.screenshot({ path: `${OUT}/inbox-afk-${tag}-followed.png` })
    // The list moves again, then the owner clicks on what is still on screen.
    core.q = 'New one?'
    await pane.getByRole('button', { name: /^(Answer|Pick|Send)/ }).first().click()
    const told = await pane.getByText(/Nothing was recorded/).first().waitFor({ timeout: 5000 }).then(() => true, () => false)
    check(`${tag}: a click after the list moved is refused in words`, told && !core.recorded.length, core.recorded.join())
    check(`${tag}: the new question is read`, await pane.getByText('Yes to New one?').waitFor({ timeout: 5000 }).then(() => true, () => false))
    if (OUT) await page.screenshot({ path: `${OUT}/inbox-afk-${tag}-moved.png` })
    check(`${tag}: no page error`, !errors.length, errors.join('; '))
    await page.close()
  }))
} finally {
  await browser?.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
