// Supervisor strip check (item_416, owner pick A), fixture data, gundam dark.
// Usage: node scripts/sup-strip-check.mjs <out dir>
// Per form (laptop, phone): the Desk with the strip (chat folded), then Details clicked, which
// must open the chat pane on the R4-VN thread with the detail above it. Exits 1 on a failed check.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

// cdx remaps HOME: the browser cache stays under the real home unless set.
process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const out = process.argv[2]
if (!out) { console.error('usage: node scripts/sup-strip-check.mjs <out dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const PORT = 4398, root = new URL('..', import.meta.url).pathname, base = `http://localhost:${PORT}`
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: root })
for (let i = 0; i < 80; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] })
let bad = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++ }
try {
  for (const [form, vp] of [['laptop', { width: 1440, height: 900 }], ['phone', { width: 412, height: 915 }]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('sup-init')) return
      sessionStorage.setItem('sup-init', '1')
      localStorage.setItem('nest.theme', 'gundam'); localStorage.setItem('nest.mode', 'dark'); localStorage.setItem('nest.head', 'gl')
      localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.thread', 'butler')
    })
    const page = await ctx.newPage()
    await page.goto(`${base}/desk`)
    await page.waitForSelector('.sup-strip')
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(3000)
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    check(!/255, 255, 255/.test(bg), `${form}: dark background (${bg})`)
    check(await page.locator('.b-rail:not(.folded)').count() === 0, `${form}: chat folded on the Desk shot`)
    const line = await page.locator('.sup-strip .sup-st').innerText()
    console.log(`     ${form}: status line "${line}", children ${await page.locator('.sup-strip .sup-kid').count()}`)
    await page.screenshot({ path: resolve(out, `strip-${form}.png`) })
    await page.locator('.sup-strip').screenshot({ path: resolve(out, `strip-${form}-zoom.png`) })
    await page.locator('.sup-strip button', { hasText: 'Details' }).click()
    await page.waitForSelector('.sup-detail', { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(1500)
    check(await page.locator('.sup-detail').count() === 1, `${form}: Details opens the chat pane with the supervisor detail`)
    check(await page.locator('.rl-thread.k-supervisor.on').count() === 1, `${form}: R4-VN thread picked`)
    await page.screenshot({ path: resolve(out, `detail-${form}.png`) })
    if (await page.locator('.sup-detail').count()) await page.locator('.sup-detail').screenshot({ path: resolve(out, `detail-${form}-zoom.png`) })
    await ctx.close()
  }
} finally {
  await browser.close()
  server.kill()
}
process.exit(bad ? 1 : 0)
