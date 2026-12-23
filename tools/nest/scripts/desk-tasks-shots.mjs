// Background tasks of a session (item_475) in the Desk detail, fixture data, gundam dark, laptop and phone.
// Usage: node scripts/desk-tasks-shots.mjs <out_dir>   (exits 1 on a failed check)
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const out = process.argv[2]
if (!out) { console.error('usage: desk-tasks-shots.mjs <out_dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const PORT = Number(process.env.SHOTS_PORT) || 4347
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (n, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${got ? ` (${got})` : ''}`); if (!pass) failed.push(n) }
const browser = await chromium.launch()
try {
  await Promise.all([['laptop', 1440, 900, false], ['phone', 390, 844, true]].map(async ([size, width, height, hasTouch]) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch, reducedMotion: 'reduce' })
    await ctx.addInitScript(() => {
      localStorage.setItem('nest.theme', 'gundam'); localStorage.setItem('nest.mode', 'dark')
      localStorage.setItem('nest.rail', 'folded')
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(15000)
    await page.goto(`${base}/desk`, { waitUntil: 'networkidle' })
    if (size === 'phone') await page.locator('button.seg').filter({ hasText: /moving/i }).first().click()
    await page.locator('[data-sess="s-hub"]').first().click()
    await page.getByRole('tab', { name: 'Overview', exact: true }).click()  // a session opens on its transcript
    const list = page.locator('.bgt')
    await list.waitFor()
    await list.scrollIntoViewIfNeeded()
    await page.evaluate(() => document.fonts.ready)
    const rows = (await list.locator('.tl').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
    check(`${size} lists both tasks with their time`, rows.length === 2 && rows.every((t) => / \d+m$/.test(t)), rows.join(' | '))
    const wide = await list.evaluate((e) => e.scrollWidth > e.clientWidth + 1)
    check(`${size} nothing overflows`, !wide)
    await page.screenshot({ path: `${out}/desk-tasks-${size}.png` })
    await list.screenshot({ path: `${out}/desk-tasks-${size}-zoom.png` })
  }))
} catch (e) { check('walk', false, String(e).slice(0, 300)) } finally {
  await browser.close()
  try { process.kill(-server.pid) } catch { /* gone */ }
}
process.exit(failed.length ? 1 : 0)
