// Rail head over time (item_249 motion D): shoots the Desk rail head every few hundred ms on the
// fixture dev server and counts the frames that differ from the one before. Writes
// frame-NN.png and a contact sheet (ImageMagick montage) in out_dir.
// Usage: node scripts/rail-head-strip.mjs <out_dir> [secs=16] [every_ms=500] [theme=gundam] [mode=dark]
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const OUT = process.argv[2]
if (!OUT) { console.error('usage: rail-head-strip.mjs <out_dir> [secs] [every_ms] [theme] [mode]'); process.exit(2) }
const SECS = Number(process.argv[3]) || 16, EVERY = Number(process.argv[4]) || 500
const THEME = process.argv[5] || '', MODE = process.argv[6] || ''
const PORT = Number(process.env.PERF_PORT) || 4396
mkdirSync(OUT, { recursive: true })
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname })
const base = `http://localhost:${PORT}`
for (let i = 0; i < 80; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const browser = await chromium.launch({ headless: true, args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, timezoneId: 'Europe/Paris' })
  const page = await ctx.newPage()
  await page.addInitScript(([t, m]) => { if (t) localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
  await page.addInitScript(() => {
    window.__draws = 0
    for (const C of [WebGLRenderingContext, WebGL2RenderingContext])
      for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const o = C.prototype[k]; if (o) C.prototype[k] = function (...a) { window.__draws++; return o.apply(this, a) }
      }
  })
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await page.goto(base + '/desk', { waitUntil: 'networkidle' })
  await page.bringToFront()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const head = page.locator('.b-rail .rail-head.on')
  await head.waitFor({ timeout: 10000 })
  // Headless focus can land before or after the head mounts: fire focus until the loop draws.
  for (let i = 0; i < 5; i++) {
    const a = await page.evaluate(() => window.__draws)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.waitForTimeout(1000)
    if ((await page.evaluate(() => window.__draws)) > a) break
  }
  await page.waitForTimeout(2000) // past the greeting wave
  const d0 = await page.evaluate(() => window.__draws)
  const files = []
  let prev = null, moved = 0
  const t0 = Date.now()
  for (let i = 0; Date.now() - t0 < SECS * 1000; i++) {
    const at = Date.now()
    const f = `${OUT}/frame-${String(i).padStart(2, '0')}.png`
    const buf = await head.screenshot({ path: f })
    const changed = prev !== null && !buf.equals(prev)
    if (changed) moved++
    prev = buf
    files.push(['-label', `${((at - t0) / 1000).toFixed(1)}s${changed ? ' *' : ''}`, f])
    await page.waitForTimeout(Math.max(0, EVERY - (Date.now() - at)))
  }
  const draws = (await page.evaluate(() => window.__draws)) - d0
  execFileSync('montage', [...files.flat(), '-tile', '8x', '-geometry', '+4+4', '-pointsize', '28', '-font', process.env.STRIP_FONT || '/usr/share/fonts/noto/NotoSans-Regular.ttf', '-background', '#111', '-fill', '#ddd', `${OUT}/sheet.png`])
  console.log(JSON.stringify({ frames: files.length, changedFromPrevious: moved, drawsPerSec: +(draws / SECS).toFixed(1), sheet: `${OUT}/sheet.png` }))
} finally { await browser.close(); server.kill() }
