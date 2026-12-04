// Headless check of images in a session chat (item_356): a vault image path in a reply shows
// as a thumbnail inside the chat column, a tap opens the viewer, Fit / 1:1 and Esc work (fixtures).
// Usage: SHOTS_PORT=4396 OUT=dir [THEME=gundam:dark] node scripts/chat-images-check.mjs
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4396
const OUT = process.env.OUT  // vault Research/<topic>/, never local/state
if (!OUT) { console.error('set OUT to the vault Research folder'); process.exit(2) }
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got !== undefined ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const [THEME, MODE = ''] = (process.env.THEME || 'gundam:dark').split(':')
const sfx = `${THEME}${MODE && '-' + MODE}`
const browser = await chromium.launch({ channel: 'chromium' })
try {
  for (const [tag, w, h] of [['laptop', 1440, 900], ['phone', 368, 812]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
    await page.goto(`${base}/desk?pid=4242&tab=transcript`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.rimg img', { timeout: 5000 }).catch(() => {})
    const thumbs = page.locator('.rimg')
    check(`${tag}: two thumbnails in the reply`, await thumbs.count() === 2, await thumbs.count())
    check(`${tag}: the notes path stays text`, await page.locator('.chat p', { hasText: 'Research/agenda/notes.md' }).count() > 0)
    await thumbs.last().scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    const fit = await page.evaluate(() => {
      const t = document.querySelector('.rimg'), img = t?.querySelector('img'), col = t?.parentElement
      const r = t?.getBoundingClientRect(), c = col?.getBoundingClientRect()
      return { inside: !!r && !!c && r.left >= c.left - 1 && r.right <= c.right + 1, h: Math.round(img?.getBoundingClientRect().height ?? 0), loaded: (img?.naturalWidth ?? 0) > 0 }
    })
    check(`${tag}: thumbnail loads and fits the column`, fit.inside && fit.loaded, JSON.stringify(fit))
    check(`${tag}: thumbnail height capped`, fit.h > 40 && fit.h <= (tag === 'phone' ? 160 : 220), fit.h)
    await page.screenshot({ path: `${OUT}/chat-${tag}-${sfx}.png` })
    // Tap opens the viewer in Fit, a click on the image goes to 1:1, Esc closes.
    await thumbs.first().click()
    const v = page.locator('.imgv')
    check(`${tag}: tap opens the viewer`, await v.count() === 1)
    check(`${tag}: viewer names the file`, (await page.locator('.imgv-n').innerText().catch(() => '')).includes('agenda-laptop-dark.png'))
    await page.waitForTimeout(200)
    const fb = await page.locator('.imgv-c img').evaluate((e) => Math.round(e.getBoundingClientRect().bottom)).catch(() => 9999)
    check(`${tag}: fit keeps the whole image on screen`, fb <= h, fb)
    await page.screenshot({ path: `${OUT}/chat-${tag}-viewer-${sfx}.png` })
    await page.locator('.imgv-c img').click()
    const one = await page.locator('.imgv-c img').evaluate((e) => [e.naturalWidth, Math.round(e.getBoundingClientRect().width)]).catch(() => [0, 0])
    check(`${tag}: 1:1 shows real pixels`, one[0] === 1600 && one[1] === 1600, `${one[0]} natural, ${one[1]} shown`)
    check(`${tag}: key reads 1:1`, /1:1/.test(await page.locator('.imgv-k').innerText()))
    await page.screenshot({ path: `${OUT}/chat-${tag}-viewer-1to1-${sfx}.png` })
    await page.keyboard.press('Escape')
    check(`${tag}: Esc closes`, await v.count() === 0)
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
