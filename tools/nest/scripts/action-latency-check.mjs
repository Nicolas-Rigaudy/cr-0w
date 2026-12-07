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

// Arms an in-page timer: starts at the click, stops when no row title holds `title`.
const arm = (page, title) => page.evaluate((title) => {
  window.__t = new Promise((res) => {
    let t0 = 0
    document.addEventListener('click', () => { t0 = performance.now() }, { capture: true, once: true })
    const gone = () => ![...document.querySelectorAll('span.t b')].some((e) => e.textContent.includes(title))
    const obs = new MutationObserver(() => { if (t0 && gone()) { obs.disconnect(); res(performance.now() - t0) } })
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
    setTimeout(() => res(-1), 5000)
  })
}, title)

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
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
