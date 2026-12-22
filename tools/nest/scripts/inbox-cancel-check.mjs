// Headless check of Cancel on an Inbox question (item_546): Back keeps it, the confirm cancels it (fixtures).
// Usage: SHOTS_PORT=4396 OUT=dir [THEME=gundam:dark] node scripts/inbox-cancel-check.mjs
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4396
const OUT = process.env.OUT  // optional: shots of the sheet
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const [THEME, MODE = ''] = (process.env.THEME || 'gundam:dark').split(':')
let browser
try {
  browser = await chromium.launch()
  // Both sizes at once: the fixtures live in each page, so they share nothing.
  await Promise.all([['laptop', 1440, 900], ['phone', 368, 812]].map(async ([tag, width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
    await page.goto(base + '/inbox', { waitUntil: 'networkidle' })
    await page.locator('button', { hasText: 'footer links' }).first().click()
    const dock = page.locator('.ask-q')
    const sheet = page.locator('.sheet[role="dialog"]')
    const cancel = dock.getByRole('button', { name: 'Cancel', exact: true })
    await dock.waitFor({ timeout: 5000 })

    await cancel.click()
    await sheet.waitFor({ timeout: 5000 })
    check(`${tag}: the sheet names the question`, (await sheet.innerText()).includes('Which footer layout?'))
    const top = await sheet.getByRole('button', { name: 'Cancel the question' }).evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })
    check(`${tag}: the confirm is in view and on top`, top)
    if (OUT) { await page.waitForTimeout(2500); await page.screenshot({ path: `${OUT}/inbox-cancel-${tag}.png` }) }
    await sheet.getByRole('button', { name: 'Back', exact: true }).click()
    await page.waitForTimeout(600)
    check(`${tag}: Back closes the sheet`, await sheet.count() === 0)
    check(`${tag}: Back keeps the question open (AC1)`, await dock.count() === 1 && await cancel.isEnabled())

    await cancel.click()
    await sheet.getByRole('button', { name: 'Cancel the question' }).click()
    const gone = await dock.waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false)
    check(`${tag}: the confirm cancels the question (AC2)`, gone && await sheet.count() === 0)
    check(`${tag}: no page error`, !errors.length, errors.join('; '))
    await page.close()
  }))
} finally {
  await browser?.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
