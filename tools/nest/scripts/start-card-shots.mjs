// Start card checks and shots (item_443) on fixture data, gundam dark, laptop and phone.
// Usage: node scripts/start-card-shots.mjs <out_dir>   (exits 1 on a failed check)
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
// cdx runs with a sandboxed HOME: the browser lives in the real home cache (as shots.mjs).
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const out = process.argv[2]
if (!out) { console.error('usage: start-card-shots.mjs <out_dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const PORT = Number(process.env.SHOTS_PORT) || 4343
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
const failed = []
let browser

async function walk([size, w, h]) {
  const check = (n, pass) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${size} ${n}`); if (!pass) failed.push(`${size} ${n}`) }
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: size === 'phone' })
  await ctx.addInitScript(() => { localStorage.setItem('nest.theme', 'gundam'); localStorage.setItem('nest.mode', 'dark') })
  const page = await ctx.newPage()
  page.setDefaultTimeout(10_000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}/projects?p=cr-0w`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  const fold = page.getByRole('button', { name: /^Fold/ })
  if (await fold.count()) await fold.first().click()
  const open = () => page.getByRole('button', { name: /^Start item_/ }).first().click()
  await open()
  const card = page.locator('.startcard')
  await card.waitFor()
  await page.waitForFunction(() => !document.querySelector('.startcard')?.textContent.includes('checking'))
  await page.waitForTimeout(400)
  const b = await card.boundingBox()
  if (size === 'phone') check('fills the screen', b.x === 0 && b.y === 0 && b.width === w && b.height === h)
  else check('is centred', Math.abs(b.x * 2 + b.width - w) < 3 && Math.abs(b.y * 2 + b.height - h) < 3 && b.width < w / 2)
  // The theme's click effect (.mx-sys) plays over every dialog, then leaves.
  const settled = () => page.waitForFunction(() => !document.querySelector('.mx-sys')?.childElementCount)
  const seen = {}
  for (const [key, label] of [['now', 'Now'], ['next', 'Next free slot'], ['tonight', 'Tonight · AFK'], ['daily', 'Every day']]) {
    const c = card.getByRole('radio', { name: label })
    await c.click()
    const text = await c.locator('.sc-r').innerText()
    check(`${key} shows its start (${text})`, (key === 'now' ? /^now/ : /\d\d:\d\d/).test(text))
    seen[key] = await card.locator('.sc-bar.k-this').evaluate((e) => e.style.left)
    const cut = await card.locator('.sc-c').evaluateAll((es) => es.some((e) => e.scrollWidth > e.clientWidth + 1))
    check(`${key} cuts no text`, !cut)
    await settled()
    await page.screenshot({ path: `${out}/${size}-${key}.png` })
    if (key === 'next') await card.locator('.sc-tl').screenshot({ path: `${out}/${size}-timeline-zoom.png` })
  }
  check(`the mark moves (${Object.values(seen).join(' ')})`, new Set(Object.values(seen)).size >= 3)
  await card.getByRole('radio', { name: 'With me' }).click()
  await settled()
  await page.screenshot({ path: `${out}/${size}-session.png` })
  check('the card body scrolls to its end', await card.locator('.sc-body').evaluate((e) => { e.scrollTop = 1e5; return e.scrollTop + e.clientHeight >= e.scrollHeight - 1 }))
  check('no sideways overflow', await card.evaluate((e) => e.scrollWidth <= e.clientWidth))
  await page.keyboard.press('Escape')
  check('Escape closes', (await card.count()) === 0)
  await open()
  await card.getByRole('button', { name: 'Add to queue' }).click()
  const toast = page.locator('.sc-toast')
  const undo = toast.getByRole('button', { name: 'Undo' })
  await undo.waitFor()
  await settled()
  await page.screenshot({ path: `${out}/${size}-toast.png` })
  await undo.click()
  await toast.getByText('Removed from the queue').waitFor()
  check('queued, then undone', true)
  check(`no page error ${errors.join(' | ')}`, errors.length === 0)
  await ctx.close()
}

try {
  for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
  browser = await chromium.launch()
  await Promise.all([['laptop', 1440, 900], ['phone', 390, 844]].map(walk))
} finally {
  await browser?.close()
  process.kill(-server.pid)
}
if (failed.length) { console.error(`${failed.length} failed`); process.exit(1) }
