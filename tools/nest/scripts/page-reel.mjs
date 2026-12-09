// Page motion reel (req_036, motion design system): records the shared page entry (first load of Desk)
// and page change (Desk to Inbox) per theme from fixtures, with the motion preview on. Frames come from
// seeking the paused animations (30 fps). An animation the clock has passed is finished, as in real playback (its end handlers run, lines are removed), so slow screenshots do not stretch the timing.
// Writes <out dir>/<clip>-<theme>.webp (animated), .gif and -timeline.json (checked by motion-check.mjs).
// --clips=rows records list rows on Inbox once the entry is over: a row jumps to the top (rows-move), then a
// new row arrives at the top (rows-new). --clips=card opens a sheet from a project card and closes it
// (card-open, card-close). --clips=status turns a project's health tag to TRACK (status). --clips=lock records
// the Inbox first load through the target lock (lock). --clips=living records 6 s of the living background on a page (--page=home).
// Usage: node scripts/page-reel.mjs <out dir> [--themes=gundam,cyber,modern] [--size=laptop|cover] [--clips=entry,change,rows,card,status,lock,living]
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const args = process.argv.slice(2)
const dir = args.find((a) => !a.startsWith('--'))
if (!dir) throw new Error('usage: page-reel.mjs <out dir> [--themes=a,b] [--size=laptop|cover]')
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1]
const THEMES = opt('themes', 'gundam,cyber,modern').split(',')
const SIZE = opt('size', 'laptop')
const CLIPS = opt('clips', 'entry,change').split(',')
const LIVE = opt('page', 'home'), LIVE_PATH = LIVE === 'home' ? '' : LIVE
const [vw, vh, dpr] = SIZE === 'cover' ? [368, 812, 2] : [1440, 900, 1]
const PORT = 4398, FPS = 30, HOLD = 1.0
const root = new URL('..', import.meta.url).pathname
const TMP = join(root, '.tmp', 'page-reel')
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: root })
const base = `http://localhost:${PORT}`
for (let i = 0; i < 80; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const browser = await chromium.launch({ headless: true, args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] })
const frame = (tmp, i) => join(tmp, `f${String(i).padStart(4, '0')}.png`)

async function seekAll(page, name, len) {
  await page.waitForFunction(() => globalThis.__nestMotion, null, { timeout: 15000 })
  // Owner rule: clips are shown in dark mode. Stop rather than record a light clip.
  const mode = await page.evaluate(() => document.documentElement.dataset.mode)
  if (mode !== 'dark') throw new Error(`${name}: page is in ${mode} mode, not dark`)
  const end = await page.evaluate(() => {
    const ends = globalThis.__nestMotion.anims.map((a) => a.effect?.getComputedTiming().endTime ?? 0).filter((e) => Number.isFinite(e))
    return Math.max(0, ...ends)
  }).then((e) => len ?? e)
  const tmp = join(TMP, name); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true })
  // Timeline of every animation (target, rect, timing, keyframes) for scripts/motion-check.mjs.
  const timeline = await page.evaluate(() => globalThis.__nestMotion.anims.map((a) => {
    const e = a.effect, t = e?.target, r = t?.getBoundingClientRect?.(), tm = e?.getTiming?.() ?? {}
    return {
      target: t ? `${t.tagName.toLowerCase()}.${[...t.classList].join('.')}` : null,
      line: t?.classList?.contains('mx-sys-ln') ? (t.style.height === '1px' ? 'h' : 'v') : null,
      rect: r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null,
      at: t?.classList?.contains('mx-sys-ln') ? Math.round(parseFloat(t.style.height === '1px' ? t.style.top : t.style.left)) : null,
      delay: Math.round(tm.delay ?? 0), duration: Math.round(Number(tm.duration) || 0),
      keyframes: e?.getKeyframes?.().map((k) => Object.fromEntries(Object.entries(k).filter(([key]) => !['composite', 'computedOffset'].includes(key)))) ?? [],
    }
  }))
  writeFileSync(join(dir, `${name}-timeline.json`), JSON.stringify(timeline, null, 1))
  const n = Math.ceil((end / 1000) * FPS)
  for (let i = 0; i <= n; i++) {
    const t = Math.min(end, (i * 1000) / FPS)
    await page.evaluate((t) => new Promise((r) => {
      for (const a of globalThis.__nestMotion.anims) { const end = a.effect?.getComputedTiming().endTime; if (!Number.isFinite(end)) { a.currentTime = t; continue } if (a.playState === 'finished') continue; if (t >= end) a.finish(); else a.currentTime = t }
      requestAnimationFrame(() => requestAnimationFrame(r))
    }), t)
    await page.screenshot({ path: frame(tmp, i), scale: 'device' })
  }
  await page.evaluate(() => { for (const a of globalThis.__nestMotion.anims) { if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish(); else a.play() } globalThis.__nestMotion = undefined })
  await page.waitForTimeout(300)
  const last = n + 1
  await page.screenshot({ path: frame(tmp, last), scale: 'device' })
  const list = Array.from({ length: last + 1 }, (_, i) => `file '${frame(tmp, i)}'\nduration ${i === last ? HOLD : (1 / FPS).toFixed(5)}`).join('\n') + `\nfile '${frame(tmp, last)}'\n`
  writeFileSync(join(tmp, 'list.txt'), list)
  const inp = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(tmp, 'list.txt')]
  const gw = SIZE === 'cover' ? 368 : 1080
  execFileSync('ffmpeg', [...inp, '-vf', `fps=${FPS},scale=${gw}:-1:flags=lanczos`, '-c:v', 'libwebp_anim', '-lossless', '1', '-compression_level', '4', '-loop', '0', join(dir, `${name}.webp`)])
  execFileSync('ffmpeg', [...inp, '-vf', `fps=20,scale=${Math.min(gw, 960)}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, '-loop', '0', join(dir, `${name}.gif`)])
  for (const [k, f] of [[1, 0.25], [2, 0.5], [3, 0.75]]) execFileSync('cp', [frame(tmp, Math.round(n * f)), join(dir, `${name}-k${k}.png`)])
  rmSync(tmp, { recursive: true, force: true })
  console.log('wrote', name, `${Math.round(end)} ms`)
}

try {
  { const p = await browser.newPage(); await p.goto(base + '/desk', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500); await p.close() }
  mkdirSync(dir, { recursive: true })
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dpr })
    await ctx.addInitScript((t) => { localStorage.setItem('nest.theme', t); localStorage.setItem('nest.mode', 'dark'); localStorage.setItem('nest.motion', 'preview'); globalThis.__nestMotionHold = true }, theme)
    const page = await ctx.newPage()
    if (CLIPS.includes('entry') || CLIPS.includes('change')) {
      await page.goto(`${base}/desk`)
      await seekAll(page, `entry-${SIZE}-${theme}`)
      await page.waitForTimeout(800)
      await page.evaluate(() => { history.pushState(null, '', '/inbox'); dispatchEvent(new PopStateEvent('popstate')) })
      await seekAll(page, `change-${SIZE}-${theme}`)
    }
    if (CLIPS.includes('rows')) {
      await page.goto(`${base}/inbox`)
      await page.waitForFunction(() => globalThis.__nestMotion, null, { timeout: 15000 })
      await page.evaluate(() => { for (const a of globalThis.__nestMotion.anims) { if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish(); else a.play() } globalThis.__nestMotion = undefined })
      await page.waitForTimeout(4500)
      // The fourth open row jumps to the top of its list.
      await page.evaluate(() => { const rows = [...document.querySelectorAll('#main .irow')]; const r = rows[3]; r.parentElement.insertBefore(r, rows[0]) })
      await seekAll(page, `rows-move-${SIZE}-${theme}`)
      await page.waitForTimeout(600)
      // A new row arrives at the top.
      await page.evaluate(() => { const first = document.querySelector('#main .irow'); const n = first.cloneNode(true); first.parentElement.insertBefore(n, first) })
      await seekAll(page, `rows-new-${SIZE}-${theme}`)
    }
    if (CLIPS.includes('card')) {
      await page.goto(`${base}/projects`)
      await page.waitForFunction(() => globalThis.__nestMotion, null, { timeout: 15000 })
      await page.evaluate(() => { for (const a of globalThis.__nestMotion.anims) { if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish(); else a.play() } globalThis.__nestMotion = undefined })
      await page.waitForTimeout(4500)
      // The health tag of the first project card opens its pin sheet, then the sheet closes back.
      await page.locator('button.ptagb').first().click()
      await seekAll(page, `card-open-${SIZE}-${theme}`)
      await page.waitForTimeout(600)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(50)
      await seekAll(page, `card-close-${SIZE}-${theme}`)
    }
    if (CLIPS.includes('lock')) {
      // Inbox first load: the entry, then the reticle hunts and locks onto the first row to answer.
      await page.goto(`${base}/inbox`)
      await seekAll(page, `lock-${SIZE}-${theme}`)
    }
    if (CLIPS.includes('living')) {
      // A page (--page, default home) once the entry and the lock are over: the background alone, 6 s.
      await page.goto(`${base}/${LIVE_PATH}`)
      await page.waitForFunction(() => globalThis.__nestMotion, null, { timeout: 15000 })
      await page.evaluate(() => { for (const a of globalThis.__nestMotion.anims) { if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish() } globalThis.__nestMotion = { anims: document.getAnimations().filter((a) => !Number.isFinite(a.effect?.getComputedTiming().endTime)) }; for (const a of globalThis.__nestMotion.anims) { a.pause(); a.currentTime = 0 } })
      await page.waitForTimeout(400)
      await seekAll(page, `living-${LIVE}-${SIZE}-${theme}`, 6000)
    }
    if (CLIPS.includes('status')) {
      await page.goto(`${base}/projects`)
      await page.waitForFunction(() => globalThis.__nestMotion, null, { timeout: 15000 })
      await page.evaluate(() => { for (const a of globalThis.__nestMotion.anims) { if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish(); else a.play() } globalThis.__nestMotion = undefined })
      await page.waitForTimeout(4500)
      // The first project's health tag goes from its value to TRACK.
      await page.evaluate(() => { const t = document.querySelector('#main .ptag'); t.className = 'ptag c-d'; t.textContent = 'TRACK' })
      await seekAll(page, `status-${SIZE}-${theme}`)
    }
    await ctx.close()
  }
} finally { await browser.close(); server.kill(); rmSync(TMP, { recursive: true, force: true }) }
