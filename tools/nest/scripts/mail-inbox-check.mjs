// Headless check of mail in the Inbox (item_224): thread, reply box, Save draft (fixtures).
// Usage: SHOTS_PORT=4392 OUT=dir [THEME=gundam:dark] node scripts/mail-inbox-check.mjs
// Shots default to gundam dark, the owner's daily theme.
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4392
const OUT = process.env.OUT  // vault Research/<topic>/, never local/state
if (!OUT) { console.error('set OUT to the vault Research folder'); process.exit(2) }
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const [THEME, MODE = ''] = (process.env.THEME || 'gundam:dark').split(':')
const browser = await chromium.launch()
try {
  for (const [tag, w, h] of [['laptop', 1440, 900], ['phone', 368, 812]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
    await page.goto(base + '/inbox', { waitUntil: 'networkidle' })
    await page.locator('button', { hasText: 'Contract renewal' }).first().click()
    await page.waitForSelector('.mthread', { timeout: 5000 }).catch(() => {})
    check(`${tag}: thread shows`, await page.locator('.mmsg').count() > 0)
    await page.screenshot({ path: `${OUT}/mail-${tag}-thread.png` })
    await page.locator('.mmore').first().click()
    check(`${tag}: quoted history unfolds`, await page.locator('.mpart').count() > 0)
    await page.locator('.mmsg.on').first().screenshot({ path: `${OUT}/mail-${tag}-history.png` })
    const box = page.locator('textarea[aria-label="Reply"]')
    await box.scrollIntoViewIfNeeded()
    await box.fill('Bonjour,\nMerci, je relis le contrat et je reviens vers vous demain.\nNicolas')
    await page.locator('button', { hasText: 'Save draft' }).first().click()
    await page.waitForTimeout(600)
    const note = await page.locator('.mreply [role="status"]').innerText().catch(() => '')
    check(`${tag}: draft saved note`, /nothing sent/.test(note), note)
    check(`${tag}: text kept`, (await box.inputValue()).startsWith('Bonjour'))
    await page.screenshot({ path: `${OUT}/mail-${tag}-saved.png` })
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
