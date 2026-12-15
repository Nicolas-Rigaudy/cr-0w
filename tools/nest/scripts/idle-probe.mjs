// What runs on an idle screen (item_249): running CSS animations, GL draws and rail head state
// over a few seconds on the fixture dev server, laptop layout, focused window.
// Usage: node scripts/idle-probe.mjs [path=/desk] [secs=4]
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
const PATH = process.argv[2] || '/desk'
const SECS = Number(process.argv[3]) || 4
const PORT = Number(process.env.PERF_PORT) || 4394
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname })
const base = `http://localhost:${PORT}`
for (let i = 0; i < 80; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const browser = await chromium.launch({ headless: true, args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, timezoneId: 'Europe/Paris' })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    const w = window
    w.__draws = 0; w.__by = {}
    for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
      for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'].filter((k) => proto[k])) {
        const f = proto[k]
        proto[k] = function (...a) {
          w.__draws++
          const c = this.canvas, id = c.className || c.parentElement?.className || '?'
          w.__by[id] = (w.__by[id] || 0) + 1
          return f.apply(this, a)
        }
      }
    }
  })
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await page.goto(base + PATH, { waitUntil: 'networkidle' })
  await page.bringToFront()
  // The head loops read focus at mount; a headless page can mount before it gets focus.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForTimeout(1500)
  await page.evaluate(() => { window.__draws = 0; window.__by = {} })
  await page.waitForTimeout(SECS * 1000)
  const r = await page.evaluate((secs) => {
    const anims = document.getAnimations().filter((a) => a.playState === 'running').map((a) => {
      const el = a.effect?.target
      const cls = el ? `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}${a.effect.pseudoElement || ''}` : '?'
      return `${a.animationName || a.constructor.name} on ${cls}`
    })
    const counts = {}
    for (const a of anims) counts[a] = (counts[a] || 0) + 1
    const rh = document.querySelector('.rail-head')
    return {
      focus: document.hasFocus(), drawsPerSec: window.__draws / secs, drawsBy: window.__by,
      railHead: rh ? { on: rh.classList.contains('on'), rect: rh.getBoundingClientRect().toJSON() } : null,
      roam: !!document.querySelector('.roam-head, .rh-roam'),
      animations: counts,
    }
  }, SECS)
  console.log(JSON.stringify(r, null, 1))
} finally { await browser.close(); server.kill() }
