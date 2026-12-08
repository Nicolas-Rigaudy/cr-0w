// Headless check of board asks (item_381): boards side by side, a click on an image zooms it,
// the zoom shows one board with tabs and arrows, selecting a board is the pick with a 3 s Undo
// window, then the ask shows its decision. The phone reads only (fixtures).
// Usage: SHOTS_PORT=4395 OUT=dir [THEME=gundam:dark] node scripts/ask-boards-check.mjs
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4395
const OUT = process.env.OUT  // vault Research/<topic>/, never local/state
if (!OUT) { console.error('set OUT to the vault Research folder'); process.exit(2) }
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got !== undefined ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const [THEME, MODE = ''] = (process.env.THEME || 'gundam:dark').split(':')
const ID = 'ask/20261204-home-hero'
const sfx = `${THEME}${MODE && '-' + MODE}`
const browser = await chromium.launch()
try {
  for (const [tag, w, h] of [['laptop', 1440, 900], ['phone', 368, 812]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
    await page.goto(`${base}/inbox?item=${encodeURIComponent(ID)}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.bstage .bcard', { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
    const cards = page.locator('.bstage .bcard')
    const n = await cards.count()
    check(`${tag}: ${tag === 'laptop' ? 'four boards side by side' : 'one board under letter tabs'}`, n === (tag === 'laptop' ? 4 : 1), n)
    if (tag === 'laptop') {
      const tops = await cards.evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)))
      check('laptop: boards share a row', new Set(tops).size < tops.length, tops.join(' '))
    }
    check(`${tag}: no Choose/Pick/Send button`, await page.locator('.bstage button', { hasText: /^(Choose|Pick|Send)/ }).count() === 0)
    check(`${tag}: the recommended board is tagged`, await page.locator('.bstage .btag.rec').count() === 1)
    await page.screenshot({ path: `${OUT}/b381-${tag}-${sfx}.png`, fullPage: true })
    // A click on the image zooms it: one board, tabs, arrows, fit fits.
    await page.locator('.bstage .bimg').first().click()
    const z = page.locator('.imgv.bz')
    check(`${tag}: a click on the image zooms`, await z.count() === 1)
    check(`${tag}: the zoom shows one board`, await z.locator('.imgv-c img').count() === 1)
    const fit = await z.locator('.imgv-c img').evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.bottom)] }).catch(() => [0, 0])
    check(`${tag}: fit shows the whole board`, fit[0] > 0 && fit[0] <= w && fit[1] <= h, `${fit[0]} wide, bottom ${fit[1]}`)
    const before = await z.locator('.bz-n').innerText()
    await z.locator('.bz-nav.next').click()
    const after = await z.locator('.bz-n').innerText()
    check(`${tag}: the arrow moves to the next board`, before !== after, `${before} → ${after}`)
    await page.screenshot({ path: `${OUT}/b381-${tag}-zoom-${sfx}.png` })
    if (tag === 'laptop') {
      // A tab in the zoom selects: the pick bar shows with its countdown, Undo cancels.
      await z.locator('.bz-tabs button').nth(2).click()
      check(`laptop: a zoom tab picks`, (await z.locator('.bbar').innerText().catch(() => '')).includes('Picked C'))
      await page.screenshot({ path: `${OUT}/b381-laptop-zoom-picked-${sfx}.png` })
      await z.locator('.bbar button', { hasText: 'Undo' }).click()
      check(`laptop: Undo cancels the pick`, await z.locator('.bbar').count() === 0)
    }
    await page.keyboard.press('Escape')
    await z.waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
    check(`${tag}: Esc closes the zoom, the ask stays`, await z.count() === 0 && await page.locator('.bstage').count() === 1)
    if (tag === 'laptop') {
      // Select B: the bar counts down; select it again, then wait out the window.
      await cards.nth(1).locator('.bhead').click()
      const bar = page.locator('.bstage .bbar')
      check('laptop: selecting a board picks it', (await bar.innerText().catch(() => '')).includes('Picked B'))
      check('laptop: the card shows PICKED', await cards.nth(1).locator('.btag.pk').count() === 1)
      await page.screenshot({ path: `${OUT}/b381-laptop-picked-${sfx}.png`, fullPage: true })
      await bar.locator('button', { hasText: 'Undo' }).click()
      check('laptop: Undo clears it', await bar.count() === 0 && await cards.nth(1).locator('.btag.pk').count() === 0)
      await cards.nth(3).locator('.bhead').click()
      await page.locator('.bfoot .inote[aria-label="Note"]').fill('thinner bar')
      await page.locator('body').click({ position: { x: 5, y: 5 } })
      const done = await page.waitForSelector('.bstage.done .bdone', { timeout: 6000 }).then(() => true, () => false)
      const txt = await page.locator('.bdone').innerText().catch(() => '')
      check('laptop: after the window the ask shows its decision', done && /D/.test(txt) && txt.includes('thinner bar'), txt.replace(/\s+/g, ' '))
      check('laptop: no pick controls once answered', await page.locator('.bstage button.bhead').count() === 0)
      await page.screenshot({ path: `${OUT}/b381-laptop-answered-${sfx}.png`, fullPage: true })
    }
    // An answered ask opened from its link reads as its decision.
    await page.goto(`${base}/inbox?item=${encodeURIComponent('ask/20261109-rail-density')}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.bdone', { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
    const t2 = await page.locator('.bdone').innerText().catch(() => '')
    check(`${tag}: an answered ask shows the answered view`, t2.includes('B, Labelled') && t2.includes('Keep the counts'), t2.replace(/\s+/g, ' '))
    const fits = await page.locator('.bdone').evaluate((e) => [...e.querySelectorAll('*')].every((c) => c.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1)).catch(() => false)
    check(`${tag}: the decision stays inside its banner`, fits)
    await page.screenshot({ path: `${OUT}/b381-${tag}-answered-link-${sfx}.png`, fullPage: true })
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
