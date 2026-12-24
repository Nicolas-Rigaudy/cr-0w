// Rescue row and sheet of the Ops queue (item_366) on fixture data.
// Usage: node scripts/rescue-shots.mjs <out_dir>   (exits 1 on a failed check)
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const out = process.argv[2]
if (!out) { console.error('usage: rescue-shots.mjs <out_dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const PORT = Number(process.env.SHOTS_PORT) || 4366
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
let browser
const walk = async (theme, size, [w, h], touch) => {
  const tag = `${size}-${theme}`
  const check = (n, pass) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${tag} ${n}`); if (!pass) failed.push(`${tag} ${n}`) }
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch, colorScheme: 'dark' })
  try {
    await ctx.addInitScript((t) => localStorage.setItem('nest.theme', t), theme)
    const page = await ctx.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => check(`no page error: ${e.message}`, false))
    await page.goto(base + '/ops', { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(3000) // the opening animation
    const tab = page.getByRole('tab', { name: /^queue/i })
    if (await tab.count()) await tab.click()
    const btn = page.getByRole('button', { name: 'Rescue work' })
    await btn.scrollIntoViewIfNeeded()
    const opacity = await btn.evaluate((e) => getComputedStyle(e).opacity)
    check('button visible without hover', (await btn.isVisible()) && opacity === '1')
    await page.screenshot({ path: `${out}/row-${tag}.png` })
    await btn.click()
    const sheet = page.getByRole('dialog')
    await sheet.waitFor()
    await page.waitForTimeout(1500)
    check('sheet names the session', (await sheet.innerText()).includes('plan the backup job'))
    await page.screenshot({ path: `${out}/sheet-${tag}.png` })
    await sheet.getByRole('button', { name: /^move$/i }).click()
    await page.getByText('moved 1 session from work to').first().waitFor()
    await page.waitForTimeout(1500)
    check('result stays on screen', await page.getByText('moved 1 session from work to').first().isVisible())
    check('row gone', (await btn.count()) === 0)
    await page.screenshot({ path: `${out}/done-${tag}.png` })
  } catch (e) { check(`walk: ${e.message.split('\n')[0]}`, false) } finally { await ctx.close() }
}
try {
  browser = await chromium.launch()
  for (const theme of ['gundam', 'cyber'])
    await Promise.all([walk(theme, 'laptop', [1440, 900], false), walk(theme, 'phone', [368, 812], true)])
} finally {
  await browser?.close()
  process.kill(-server.pid)
}
process.exit(failed.length ? 1 : 0)
