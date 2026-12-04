// Headless check of session prompts answered in the Inbox (item_358): the question dock and
// Allow once / Deny render in the row, answering sends it and the row leaves (fixtures).
// Usage: SHOTS_PORT=4394 OUT=dir [THEME=gundam:dark] node scripts/prompt-inbox-check.mjs
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4394
const OUT = process.env.OUT  // vault Research/<topic>/, never local/state
if (!OUT) { console.error('set OUT to the vault Research folder'); process.exit(2) }
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const [THEME, MODE = ''] = (process.env.THEME || 'gundam:dark').split(':')
// The row: a list entry, or the open item's title (the phone shows only the sheet).
const rowGone = async (page, title) => {
  for (let i = 0; i < 25; i++) { if (await page.locator('span.t b, h2.rt', { hasText: title }).count() === 0) return true; await page.waitForTimeout(200) }
  return false
}
const browser = await chromium.launch({ channel: 'chromium' })
try {
  for (const [tag, w, h] of [['laptop', 1440, 900], ['phone', 368, 812]]) {
    const open = async (pid) => {
      const page = await browser.newPage({ viewport: { width: w, height: h } })
      await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
      await page.goto(`${base}/inbox?item=w:session:${pid}`, { waitUntil: 'networkidle' })
      return page
    }
    // AskUserQuestion: two steps, a single pick then a multi pick and Send.
    let page = await open(6161)
    await page.waitForSelector('.dk.pa .ask-q', { timeout: 5000 }).catch(() => {})
    check(`${tag}: question dock in the row`, (await page.locator('.dk.pa').innerText().catch(() => '')).includes('Which footer layout?'))
    await page.locator('.dk.pa').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/prompt-${tag}-ask.png` })
    await page.locator('.dk.pa button', { hasText: 'Two columns' }).first().click()
    await page.waitForSelector('.dk.pa >> text=Which links stay?', { timeout: 3000 }).catch(() => {})
    check(`${tag}: second question`, await page.locator('.dk.pa', { hasText: 'Which links stay?' }).count() === 1)
    check(`${tag}: ask row listed`, await page.locator('span.t b, h2.rt', { hasText: 'footer links' }).count() > 0)
    await page.locator('.dk.pa button', { hasText: 'Blog' }).first().click()
    await page.locator('.dk.pa button', { hasText: 'Send' }).first().click()
    check(`${tag}: answered ask leaves`, await rowGone(page, 'footer links'))
    await page.close()
    // Permission: Allow once and Deny, Allow once sends.
    page = await open(5151)
    await page.waitForSelector('.dk.pa .pq', { timeout: 5000 }).catch(() => {})
    const verbs = await page.locator('.dk.pa button').allInnerTexts()
    check(`${tag}: allow once and deny`, verbs.includes('Allow once') && verbs.includes('Deny'), verbs.join('/'))
    await page.locator('.dk.pa').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/prompt-${tag}-perm.png` })
    check(`${tag}: permission row listed`, await page.locator('span.t b, h2.rt', { hasText: 'home screen' }).count() > 0)
    await page.locator('.dk.pa button', { hasText: 'Allow once' }).click()
    check(`${tag}: answered permission leaves`, await rowGone(page, 'home screen'))
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
