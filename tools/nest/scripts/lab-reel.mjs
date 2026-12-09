// Lab reel (req_036): records one Motion Lab row frame by frame from paused, seeked animations (30 fps). An animation the clock has passed is finished, as in real playback (its end handlers run, lines are removed),
// the same way page-reel.mjs records pages, so a Lab reference and a page clip share one exact clock.
// Realtime video (Playwright recordVideo) drops frames and cannot be compared at matching times.
// Writes <out>/<id>-<theme>.webp and .gif. Compare with scripts/motion-compare.py.
// Usage: node scripts/lab-reel.mjs <out dir> <lab id, e.g. W1> [--theme=gundam] [--until=3000]
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const args = process.argv.slice(2)
const [dir, id] = args.filter((a) => !a.startsWith('--'))
if (!dir || !id) throw new Error('usage: lab-reel.mjs <out dir> <lab id> [--theme=gundam] [--until=3000]')
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1]
const theme = opt('theme', 'gundam'), UNTIL = Number(opt('until', 3000)), FPS = 30
const PORT = 4399, root = new URL('..', import.meta.url).pathname
const tmp = join(root, '.tmp', 'lab-reel'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true }); mkdirSync(dir, { recursive: true })
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: root })
const base = `http://localhost:${PORT}`
for (let i = 0; i < 80; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const browser = await chromium.launch({ headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  await ctx.addInitScript((t) => {
    localStorage.setItem('nest.theme', t); localStorage.setItem('nest.mode', 'dark')
    // Hold every animation created while __labHold is set; the reel seeks them itself.
    const orig = Element.prototype.animate
    globalThis.__labAnims = []
    Element.prototype.animate = function (...a) { const an = orig.apply(this, a); if (globalThis.__labHold) { an.pause(); globalThis.__labAnims.push(an) } return an }
  }, theme)
  const page = await ctx.newPage()
  await page.goto(`${base}/lab`)
  await page.waitForSelector('.lab-fx')
  const row = page.locator('article.lab-fx', { has: page.locator('.lab-id', { hasText: new RegExp(`^${id}$`) }) })
  await row.scrollIntoViewIfNeeded()
  // Remount the row's stage by toggling calm mode, holding the animations of its first draw.
  await page.getByRole('button', { name: 'calm mode' }).click(); await page.waitForTimeout(300)
  await page.evaluate(() => { globalThis.__labHold = true })
  await page.getByRole('button', { name: 'calm mode' }).click(); await page.waitForTimeout(400)
  await page.evaluate(() => { globalThis.__labHold = false })
  // A Lab row shows every theme side by side: record the cell of the asked theme.
  const cell = row.locator(`[data-theme="${theme}"]`).last()
  const target = (await cell.count()) ? cell : row
  const n = Math.ceil((UNTIL / 1000) * FPS)
  for (let i = 0; i <= n; i++) {
    const t = (i * 1000) / FPS
    await page.evaluate((t) => new Promise((r) => { for (const a of globalThis.__labAnims) { if (a.playState === 'finished') continue; const end = a.effect?.getComputedTiming().endTime; if (Number.isFinite(end) && t >= end) a.finish(); else a.currentTime = t }; requestAnimationFrame(() => requestAnimationFrame(r)) }), t)
    await target.screenshot({ path: join(tmp, `f${String(i).padStart(4, '0')}.png`) })
  }
  const out = join(dir, `${id}-${theme}`)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(tmp, 'f%04d.png'), '-c:v', 'libwebp_anim', '-lossless', '1', '-compression_level', '4', '-loop', '0', out + '.webp'])
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(tmp, 'f%04d.png'), '-vf', 'split[a][b];[a]palettegen[p];[b][p]paletteuse', '-loop', '0', out + '.gif'])
  console.log('wrote', out, `${n + 1} frames`)
} finally { await browser.close(); server.kill(); rmSync(tmp, { recursive: true, force: true }) }
