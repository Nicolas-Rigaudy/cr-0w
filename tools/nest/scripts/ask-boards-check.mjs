// Headless check of board asks (item_381): boards side by side, a click on an image zooms it,
// the zoom shows one board with tabs and arrows. Selecting a card marks the pick, each board
// takes a comment, nothing sends before Approve and send (item_392), then the ask shows its
// decision with the comments. The phone reads only (fixtures).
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
    // The owner reviews with the butler chat folded (shots.mjs does the same).
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m); localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded') }, [THEME, MODE])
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
    check(`${tag}: no Choose/Pick/Send/Undo button on the boards`, await page.locator('.bstage button', { hasText: /^(Choose|Pick|Send|Undo)/ }).count() === 0)
    check(`${tag}: the recommended board is tagged`, await page.locator('.bstage .btag.rec').count() === 1)
    await page.screenshot({ path: `${OUT}/b392-${tag}-${sfx}.png`, fullPage: true })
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
    await page.screenshot({ path: `${OUT}/b392-${tag}-zoom-${sfx}.png` })
    if (tag === 'laptop') {
      // A tab only moves; Pick C in the zoom marks it, its comment stays with C.
      await z.locator('.bz-tabs button').nth(2).click()
      check('laptop: a zoom tab moves without picking', await z.locator('.bz-tabs button.on').count() === 0)
      await z.locator('.bz-pick button', { hasText: 'Pick C' }).click()
      check('laptop: Pick C in the zoom marks it', (await z.locator('.bz-pick button[aria-checked="true"]').innerText().catch(() => '')).includes('C picked'))
      await z.locator('.bz-pick .bcm').fill('zoom comment on C')
      await page.screenshot({ path: `${OUT}/b392-laptop-zoom-picked-${sfx}.png` })
    }
    await page.keyboard.press('Escape')
    await z.waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
    check(`${tag}: Esc closes the zoom, the ask stays`, await z.count() === 0 && await page.locator('.bstage').count() === 1)
    if (tag === 'laptop') {
      const approve = page.locator('.foot button', { hasText: 'Approve and send' })
      check('laptop: the zoom comment shows on card C', await cards.nth(2).locator('.bcm').inputValue() === 'zoom comment on C')
      // A click on the card body (not the image) selects it; it swaps the pick in single mode.
      const box = await cards.nth(1).locator('.bhead').boundingBox()
      await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2)
      check('laptop: selecting a card picks it', await cards.nth(1).locator('.btag.pk').count() === 1 && await cards.nth(2).locator('.btag.pk').count() === 0)
      await page.waitForTimeout(3500)
      check('laptop: nothing sends on its own', await page.locator('.bstage.done').count() === 0 && await approve.isEnabled())
      await cards.nth(1).locator('.bcm').fill('thinner bar')
      await page.locator('.foot .inote[aria-label="General note"]').fill('ship it')
      check('laptop: the bar sums the answer', (await page.locator('.foot .asum').innerText()).includes('1 note'), await page.locator('.foot .asum').innerText())
      await page.screenshot({ path: `${OUT}/b392-laptop-picked-${sfx}.png`, fullPage: true })
      const bar = await approve.boundingBox()
      check('laptop: Approve and send is in view without scrolling', !!bar && bar.y + bar.height <= h, bar && Math.round(bar.y))
      await approve.click()
      const done = await page.waitForSelector('.bstage.done .bdone', { timeout: 6000 }).then(() => true, () => false)
      const txt = await page.locator('.bdone').innerText().catch(() => '')
      check('laptop: Approve and send shows the decision with the board comment and the note', done && txt.includes('B, ') && txt.includes('B: thinner bar') && txt.includes('ship it') && txt.includes('zoom comment on C'), txt.replace(/\s+/g, ' '))
      check('laptop: no pick controls once answered', await page.locator('.bstage button.bhead').count() === 0)
      await page.screenshot({ path: `${OUT}/b392-laptop-answered-${sfx}.png`, fullPage: true })
    }
    // An answered ask opened from its link reads as its decision.
    await page.goto(`${base}/inbox?item=${encodeURIComponent('ask/20261109-rail-density')}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.bdone', { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
    const t2 = await page.locator('.bdone').innerText().catch(() => '')
    check(`${tag}: an answered ask shows the answered view`, t2.includes('B, Labelled') && t2.includes('Keep the counts'), t2.replace(/\s+/g, ' '))
    const fits = await page.locator('.bdone').evaluate((e) => [...e.querySelectorAll('*')].every((c) => c.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1)).catch(() => false)
    check(`${tag}: the decision stays inside its banner`, fits)
    await page.screenshot({ path: `${OUT}/b392-${tag}-answered-link-${sfx}.png`, fullPage: true })
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
