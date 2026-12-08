// Headless screenshots of Motion Lab rows (vite preview of dist/, run `npm run build` first).
// Usage: node scripts/lab-rows.mjs <out_dir> <id,id,...> [--theme=gundam:dark] [--frames=1.5,4,7]
// Writes <id>-calm.png (calm mode from load) and <id>-t<sec>.png for each frame time.
// Never opens a visible window: uses chromium-headless-shell from playwright-core.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const [out, ids] = args.filter((a) => !a.startsWith('--'))
if (!out || !ids) { console.error('usage: lab-rows.mjs <out_dir> <id,id> [--theme=gundam:dark] [--frames=1.5,4,7]'); process.exit(2) }
const [theme, mode = ''] = opt('theme', 'gundam:dark').split(':')
const frames = opt('frames', '1.5,4,7').split(',').map(Number)
mkdirSync(out, { recursive: true })

const PORT = Number(process.env.SHOTS_PORT) || 4318
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
const base = `http://localhost:${PORT}`
for (let i = 0; i < 100; i++) {
  try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) }
}

const browser = await chromium.launch()
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.addInitScript(([t, m]) => {
    localStorage.setItem('nest.theme', t)
    if (m) localStorage.setItem('nest.mode', m)
    localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded')
  }, [theme, mode])
  const page = await ctx.newPage()
  await page.goto(`${base}/lab`)
  await page.waitForSelector('.lab-fx')
  const row = (id) => page.locator('article.lab-fx', { has: page.locator('.lab-id', { hasText: new RegExp(`^${id}$`) }) })
  // Calm first: the frozen frame is the one a calm user sees from load.
  await page.getByRole('button', { name: 'calm mode' }).click()
  await page.waitForTimeout(300)
  for (const id of ids.split(',')) { const r = row(id); await r.scrollIntoViewIfNeeded(); await r.screenshot({ path: `${out}/${id}-calm.png` }) }
  await page.getByRole('button', { name: 'calm mode' }).click()
  let t0 = 0
  for (const f of frames) {
    await page.waitForTimeout(Math.max(0, (f - t0) * 1000)); t0 = f
    for (const id of ids.split(',')) { const r = row(id); await r.scrollIntoViewIfNeeded(); await r.screenshot({ path: `${out}/${id}-t${f}.png` }) }
  }
  console.log(`wrote ${out}`)
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
