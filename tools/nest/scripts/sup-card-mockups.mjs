// Render the supervisor card boards (item_416 AC1) from /lab?view=sup&opt=X, gundam dark.
// Usage: node scripts/sup-card-mockups.mjs <out dir>
// Writes <opt>-laptop.png and <opt>-phone.png per layout A, B, C.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const out = process.argv[2]
if (!out) { console.error('usage: node scripts/sup-card-mockups.mjs <out dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const PORT = 4398, root = new URL('..', import.meta.url).pathname, base = `http://localhost:${PORT}`
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: root })
for (let i = 0; i < 80; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] })
try {
  for (const [form, vp] of [['laptop', { width: 1440, height: 2200 }], ['phone', { width: 412, height: 4200 }]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })
    await ctx.addInitScript(() => { localStorage.setItem('nest.theme', 'gundam'); localStorage.setItem('nest.mode', 'dark'); localStorage.setItem('nest.head', 'gl') })
    for (const opt of ['A', 'B', 'C']) {
      const page = await ctx.newPage()
      await page.goto(`${base}/lab?view=sup&opt=${opt}`)
      await page.waitForSelector('.sup-lab')
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(2500)
      const heads = await page.locator('.sup .rail-head.on').count()
      const file = resolve(out, `${opt}-${form}.png`)
      await page.locator('.sup-lab').screenshot({ path: file })
      console.log(file, `droids live: ${heads}`)
      await page.close()
    }
    await ctx.close()
  }
} finally {
  await browser.close()
  server.kill()
}
