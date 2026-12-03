// Headless check of the Inbox doc viewer (item_354): Markdown and PDF on a review row (fixtures).
// Usage: SHOTS_PORT=4393 OUT=dir [THEME=gundam:dark] node scripts/doc-inbox-check.mjs
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4393
const OUT = process.env.OUT  // vault Research/<topic>/, never local/state
if (!OUT) { console.error('set OUT to the vault Research folder'); process.exit(2) }
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const [THEME, MODE = ''] = (process.env.THEME || 'gundam:dark').split(':')
const browser = await chromium.launch({ channel: 'chromium' })  // full Chromium: the headless shell has no PDF viewer
try {
  for (const [tag, w, h] of [['laptop', 1440, 900], ['phone', 368, 812]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
    await page.goto(base + '/inbox', { waitUntil: 'networkidle' })
    await page.locator('button', { hasText: 'MR !231' }).first().click()
    await page.waitForSelector('.docv .docmd', { timeout: 5000 }).catch(() => {})
    check(`${tag}: markdown renders`, await page.locator('.docv .md h3').count() > 0)
    check(`${tag}: table renders`, await page.locator('.docv .md table').count() > 0)
    check(`${tag}: crow block hidden`, !(await page.locator('.docv .md').innerText()).includes('```crow'))
    check(`${tag}: two tabs`, await page.locator('.docv .doctabs button').count() === 2)
    const verbs = await page.locator('button').allInnerTexts()
    check(`${tag}: approve and change verbs`, verbs.some((t) => /approve/i.test(t)) && verbs.some((t) => /change/i.test(t)))
    await page.locator('.docv').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/doc-${tag}-md.png` })
    await page.locator('.docv .doctabs button', { hasText: 'badge-spec.pdf' }).click()
    await page.waitForSelector('.docv iframe.docpdf', { timeout: 5000 }).catch(() => {})
    check(`${tag}: pdf frame`, await page.locator('.docv iframe.docpdf').count() === 1)
    check(`${tag}: open link`, /badge-spec\.pdf/.test(await page.locator('.docv .docopen').innerText()))
    await page.waitForTimeout(800)
    await page.locator('.docv').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/doc-${tag}-pdf.png` })
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
