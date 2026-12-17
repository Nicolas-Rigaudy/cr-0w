// Headless check that the Desk reply box stays docked at the bottom of the chat pane,
// with a short or a long chat, on phone and laptop, in every theme. Usage: node scripts/desk-chat-dock-check.mjs
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
const PORT = Number(process.env.SHOTS_PORT) || 4393, base = `http://localhost:${PORT}`
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: process.cwd(), detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const failed = []
const browser = await chromium.launch()
try {
  for (const theme of ['cyber', 'gundam', 'modern']) for (const [w, h] of [[368, 812], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    await page.addInitScript((t) => localStorage.setItem('nest.theme', t), theme)
    await page.goto(base + '/desk', { waitUntil: 'networkidle' })
    const n = await page.locator('button.mrow.unit').count()
    let measured = 0
    for (let i = 0; i < n; i++) {
      await page.goto(base + '/desk', { waitUntil: 'networkidle' })
      const b = page.locator('button.mrow.unit').nth(i)
      const label = ((await b.textContent()) || '').slice(0, 28)
      await b.click(); await page.waitForTimeout(900)
      const m = await page.evaluate(() => {
        const f = document.querySelector('.chat-cv form.in'); if (!f) return null
        const cv = f.closest('.chat-cv'), c = cv.querySelector('.chat')
        const p = cv.parentElement.getBoundingClientRect()
        const main = document.querySelector('#main')?.getBoundingClientRect()
        return { fb: Math.round(f.getBoundingClientRect().bottom), pb: Math.round(p.bottom), vb: Math.round(Math.min(innerHeight, main ? main.bottom : innerHeight)) }
      })
      if (!m) continue
      measured++
      // Docked: the box ends within 16px of its pane bottom (theme padding) and inside the visible screen.
      const ok = m.fb >= m.pb - 16 && m.fb <= m.vb
      console.log(`${ok ? 'PASS' : 'FAIL'} ${theme} ${w} ${label.trim()} (box ${m.fb}, pane ${m.pb}, screen ${m.vb})`)
      if (!ok) failed.push(label)
    }
    if (!measured) { console.log(`FAIL ${theme} ${w} no unit opened a reply box`); failed.push(`${theme} ${w}`) }
    await page.close()
  }
} finally { await browser.close(); process.kill(-server.pid) }
process.exit(failed.length ? 1 : 0)
