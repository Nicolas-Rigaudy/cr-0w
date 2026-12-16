// Desk Blocked pane (item_439) on fixture data, gundam dark, butler chat folded: laptop and phone
// full shots plus a 2x zoom crop of the pane. Checks the held missions, the start times and the
// limit run sit in Blocked, never in Moving.
// Usage: node scripts/desk-blocked-shots.mjs <out_dir>   (exits 1 on a failed check)
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const out = process.argv[2]
if (!out) { console.error('usage: desk-blocked-shots.mjs <out_dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const PORT = Number(process.env.SHOTS_PORT) || 4329
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (n, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${got ? ` (${got})` : ''}`); if (!pass) failed.push(n) }
const text = (l) => l.innerText().then((t) => t.replace(/\s+/g, ' ').trim(), () => '')
const LIMIT = 'Tune the boot sequence'
const browser = await chromium.launch()
try {
  for (const [size, [w, h], touch] of [['laptop', [1440, 900], false], ['phone', [390, 844], true]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch, reducedMotion: 'reduce' })
    await ctx.addInitScript(() => {
      localStorage.setItem('nest.theme', 'gundam'); localStorage.setItem('nest.mode', 'dark')
      localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded')
    })
    const page = await ctx.newPage()
    await page.goto(base + '/desk', { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(2500)
    if (size === 'phone') {
      await page.locator('.dk.m-ph .ptabs [role="tab"]').filter({ hasText: 'Blocked' }).click()
      await page.waitForTimeout(400)
      const fits = await page.evaluate(() => [...document.querySelectorAll('.dk.m-ph .ptabs [role="tab"]')].every((b) => b.scrollWidth <= b.clientWidth + 1))
      check(`${size} tab labels fit`, fits)
    }
    const pane = page.locator('.dk .p-blocked').first()
    const got = await text(pane)
    check(`${size} Blocked lists the held missions`, got.includes('Export reports as CSV') && got.includes('Compare local search engines'), got.slice(0, 120))
    check(`${size} Blocked shows a start time`, /starts \d\d:\d\d/.test(got))
    check(`${size} Blocked lists the limit run`, got.includes(LIMIT))
    if (size === 'laptop') check(`${size} Moving does not`, !(await text(page.locator('.dk .p-moving'))).includes(LIMIT))
    await pane.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await page.waitForTimeout(3500)
    await page.screenshot({ path: `${out}/desk-blocked-${size}.png` })
    const b = await pane.boundingBox()
    if (b) await page.screenshot({ path: `${out}/desk-blocked-${size}-zoom.png`, clip: { x: b.x, y: Math.max(0, b.y), width: b.width, height: Math.min(b.height, h - Math.max(0, b.y)) } })
    await ctx.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
