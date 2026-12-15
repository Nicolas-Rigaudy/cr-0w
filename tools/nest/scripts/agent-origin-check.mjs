// Headless check of the agent-asked permission card (item_347) on fixtures: Inbox row and Chat.
// Usage: SHOTS_PORT=4397 OUT=dir [THEME=gundam:dark] node scripts/agent-origin-check.mjs
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4397
const OUT = process.env.OUT  // vault Research/<topic>/, never local/state
if (!OUT) { console.error('set OUT to the vault Research folder'); process.exit(2) }
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const [THEME, MODE = 'dark'] = (process.env.THEME || 'gundam:dark').split(':')
const LINE = 'asked by agent [crow]'
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); localStorage.setItem('nest.mode', m); localStorage.setItem('nest.motion', 'calm') }, [THEME, MODE])
  await page.goto(`${base}/inbox?item=w:session:5252`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.dk.pa .pq', { timeout: 5000 }).catch(() => {})
  const card = await page.locator('.dk.pa').innerText().catch(() => '')
  check('inbox: agent line on the lambda push', card.includes(LINE), card.replace(/\s+/g, ' ').slice(0, 160))
  await page.locator('.dk.pa').scrollIntoViewIfNeeded().catch(() => {})
  await page.screenshot({ path: `${OUT}/agent-origin-inbox.png` })
  await page.goto(`${base}/inbox?item=w:session:5151`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.dk.pa .pq', { timeout: 5000 }).catch(() => {})
  check('inbox: no agent line on an owner prompt', !(await page.locator('.dk.pa').innerText().catch(() => '')).includes(LINE))
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
