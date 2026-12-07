// Click-to-change timing with a slow server (item_377): every fixture action waits LAG ms
// (?lag=), the page must change within 100 ms of the click. Prints one line per button.
// Usage: SHOTS_PORT=5199 [LAG=1000] node scripts/action-latency-check.mjs
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../package.json', import.meta.url))
const { chromium } = require('playwright-core')
const PORT = Number(process.env.SHOTS_PORT) || 5199
const LAG = Number(process.env.LAG) || 1000
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, ms) => { const pass = ms >= 0 && ms <= 100; console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: ${ms < 0 ? 'no change in 5 s' : `${ms.toFixed(0)} ms`}`); if (!pass) failed.push(name) }

// Arms an in-page timer: starts at the click, stops when no row title holds `title`, or with
// `{ shown }` once an element matching `sel` holds that text.
const arm = (page, title, { sel = 'span.t b', shown = false } = {}) => page.evaluate(([title, sel, shown]) => {
  window.__t = new Promise((res) => {
    let t0 = 0
    document.addEventListener('click', () => { t0 = performance.now() }, { capture: true, once: true })
    const has = () => [...document.querySelectorAll(sel)].some((e) => e.textContent.includes(title))
    const done = () => shown ? has() : !has()
    const obs = new MutationObserver(() => { if (t0 && done()) { obs.disconnect(); res(performance.now() - t0) } })
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
    setTimeout(() => res(-1), 5000)
  })
}, [title, sel, shown])
// Opens a confirm sheet with `button`, then times its `ok` button until `say` shows in a status line.
const sheet = async (page, name, button, ok, say, busy) => {
  await page.locator('button', { hasText: button }).first().click()
  await page.waitForSelector('.sheet', { timeout: 3000 })
  await arm(page, say, { sel: '[role=status]', shown: true })
  await page.locator('.sheet button', { hasText: ok }).click()
  check(name, await page.evaluate(() => window.__t))
  // AC2: while the call runs, the button that opened the sheet reads pending and is locked.
  if (busy) {
    const n = await page.locator('button[disabled][aria-busy=true]', { hasText: busy }).count()
    console.log(`${n ? 'PASS' : 'FAIL'} ${name} pending label "${busy}"`)
    if (!n) failed.push(`${name} pending`)
  }
}

const browser = await chromium.launch()
try {
  const open = async (path) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await page.goto(`${base}${path}${path.includes('?') ? '&' : '?'}lag=${LAG}`, { waitUntil: 'networkidle' })
    return page
  }
  // Session question: two picks then Send.
  let page = await open('/inbox?item=w:session:6161')
  await page.waitForSelector('.dk.pa .ask-q', { timeout: 5000 })
  await page.locator('.dk.pa button', { hasText: 'Two columns' }).first().click()
  await page.waitForSelector('.dk.pa >> text=Which links stay?', { timeout: 3000 })
  await page.locator('.dk.pa button', { hasText: 'Blog' }).first().click()
  await arm(page, 'footer links')
  await page.locator('.dk.pa button', { hasText: 'Send' }).first().click()
  check('inbox: session question Send', await page.evaluate(() => window.__t))
  await page.close()
  // Session permission: Allow once.
  page = await open('/inbox?item=w:session:5151')
  await page.waitForSelector('.dk.pa .pq', { timeout: 5000 })
  await arm(page, 'home screen')
  await page.locator('.dk.pa button', { hasText: 'Allow once' }).click()
  check('inbox: permission Allow once', await page.evaluate(() => window.__t))
  await page.close()
  // MRs: start a threads review, then an MR session on a branch.
  page = await open('/mrs?mr=239')
  await sheet(page, 'mrs: Answer threads', 'Answer threads', 'Start review', 'Starting the threads review', 'Starting…')
  await page.close()
  page = await open('/mrs?mr=239')
  await sheet(page, 'mrs: branch Open MR', 'Open MR', 'Open session', 'Opening a session for', 'Opening…')
  await page.close()
  // Projects: a repo session, then a backlog item Start (its prompt loads first).
  page = await open('/projects')
  await sheet(page, 'projects: Repo session', 'Repo session', 'Open session', 'Opening a session in', 'Opening…')
  await page.close()
  page = await open('/projects')
  const item = page.locator('button[aria-label^="Start "], button[aria-label^="Continue "]').first()
  await arm(page, 'Starting…', { sel: 'button[aria-busy=true]', shown: true })
  await item.click()
  check('projects: item Start pending', await page.evaluate(() => window.__t))
  await page.waitForSelector('.sheet', { timeout: 5000 })
  await arm(page, 'Starting ', { sel: '[role=status]', shown: true })
  await page.locator('.sheet button', { hasText: 'Start session' }).click()
  check('projects: item Start session', await page.evaluate(() => window.__t))
  await page.close()
  // Ops: a mission Start now from its Run now menu, then a routine Pause through its sheet.
  page = await open('/ops')
  await page.locator('.og-q.k-mission button.og-go', { hasText: 'Run now' }).first().click()
  await arm(page, 'Starting ', { sel: '[role=status]', shown: true })
  await page.locator('.ops-menu button[role=menuitem]', { hasText: 'Start now' }).first().click()
  check('ops: mission Start now', await page.evaluate(() => window.__t))
  const n = await page.locator('.og-q.k-mission button[disabled][aria-busy=true]', { hasText: 'Starting…' }).count()
  console.log(`${n ? 'PASS' : 'FAIL'} ops: mission Start now pending label "Starting…"`)
  if (!n) failed.push('ops: mission Start now pending')
  await page.locator('.og-q.k-routine button.og-more').first().click()
  await page.locator('.og-menu button[role=menuitem]', { hasText: /^(Pause|Resume)$/ }).first().click()
  await page.waitForSelector('.sheet', { timeout: 3000 })
  await arm(page, 'ing ', { sel: '[role=status]', shown: true })
  await page.locator('.sheet button', { hasText: /^(Pause|Resume)$/ }).click()
  check('ops: routine Pause', await page.evaluate(() => window.__t))
  await page.close()
  // Desk: Pause on a working session, then Done on an idle one, from the detail actions.
  const desk = async (pid, name, button, ok, say, busy) => {
    page = await open(`/desk?pid=${pid}&tab=overview`)
    await page.locator('.macts button', { hasText: button }).first().click()
    await page.waitForSelector('.sheet', { timeout: 3000 })
    await arm(page, say, { sel: '[role=status]', shown: true })
    await page.locator('.sheet button', { hasText: ok }).click()
    check(name, await page.evaluate(() => window.__t))
    const n = await page.locator('.macts button[disabled][aria-busy=true]', { hasText: busy }).count()
    console.log(`${n ? 'PASS' : 'FAIL'} ${name} pending label "${busy}"`)
    if (!n) failed.push(`${name} pending`)
    await page.close()
  }
  await desk(4242, 'desk: Pause', 'Pause', 'Pause', 'Pause ', 'Pausing…')
  await desk(7272, 'desk: Done', 'Done', 'Close and file done', 'Done ', 'Closing…')
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
