// Ops account lanes (item_440) on fixture data, gundam dark, butler chat folded: laptop and phone
// full shots, plus a 2x zoom crop of the accounts group. Checks one lane per account and a HELD row.
// Usage: node scripts/ops-accounts-shots.mjs <out_dir>   (exits 1 on a failed check)
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const out = process.argv[2]
if (!out) { console.error('usage: ops-accounts-shots.mjs <out_dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const PORT = Number(process.env.SHOTS_PORT) || 4327
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (n, pass) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${n}`); if (!pass) failed.push(n) }
const browser = await chromium.launch()
try {
  for (const [size, [w, h], touch] of [['laptop', [1440, 900], false], ['phone', [368, 812], true]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch })
    await ctx.addInitScript(() => {
      localStorage.setItem('nest.theme', 'gundam'); localStorage.setItem('nest.mode', 'dark')
      localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded')
    })
    const page = await ctx.newPage()
    await page.goto(base + '/ops', { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(2500)
    const tags = await page.$$eval('.og-acct .og-tag', (es) => es.map((e) => e.textContent))
    check(`${size} one lane per account (${tags.join(',')})`, tags.length === 3)
    check(`${size} held rows`, (await page.$$('.og-held')).length >= 2)
    await page.screenshot({ path: `${out}/accounts-${size}.png`, fullPage: true })
    const grp = await page.$('.og-day')
    if (grp) {
      const b = await grp.boundingBox()
      const rows = await page.$$eval('.og-acct, .og-held', (es) => Math.max(...es.map((e) => e.getBoundingClientRect().bottom)))
      await page.screenshot({ path: `${out}/accounts-${size}-zoom.png`, clip: { x: b.x, y: b.y, width: b.width, height: Math.max(40, rows - b.y + 4) } })
    }
    await ctx.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
