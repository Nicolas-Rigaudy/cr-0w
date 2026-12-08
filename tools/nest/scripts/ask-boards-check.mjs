// Headless check of the ask viewer (item_395, layout 393-A): Report and Questions tabs, one option
// big on the stage over a filmstrip. A click on a frame moves the stage and picks it; ‹ › and the
// arrow keys only move. A click on the stage opens the pop-up: free wheel zoom (below fit and past
// 1:1), drag pan, Reset, no Fit / 1:1, arrows switch options, Esc closes. Nothing sends before
// Approve (item_392), then the ask shows its decision, on laptop and phone (fixtures).
// Usage: SHOTS_PORT=4395 OUT=dir [THEME=gundam:dark] [ONLY=laptop|phone] node scripts/ask-boards-check.mjs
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
const sizes = [['laptop', 1440, 900], ['phone', 368, 812]].filter(([t]) => !process.env.ONLY || process.env.ONLY === t)
const browser = await chromium.launch()
try {
  for (const [tag, w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    // The owner reviews with the butler chat folded (shots.mjs does the same).
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m); localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded') }, [THEME, MODE])
    await page.goto(`${base}/inbox?item=${encodeURIComponent(ID)}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.bstage .av-th img', { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(400)
    const v = page.locator('.bstage')
    const frames = v.locator('.av-film .av-th')
    const cap = () => v.locator('.av-cap .bl').innerText()
    check(`${tag}: one option on the stage over four frames`, await v.locator('.av-stage img').count() === 1 && await frames.count() === 4, await frames.count())
    check(`${tag}: Report and Questions tabs, no Compare`, await v.locator('.av-tabs [role=tab]').allInnerTexts().then((t) => t.length === 2 && /Report/.test(t[0]) && /Questions/.test(t[1])))
    check(`${tag}: no kind tag in the header`, await page.locator('.read .rh .ki').count() === 0)
    check(`${tag}: no "picked" pill`, await page.locator('.read', { hasText: /\b[A-D] picked\b/ }).count() === 0)
    check(`${tag}: the stage opens on the recommended option`, await cap() === 'B' && await v.locator('.av-cap .btag.rec').count() === 1, await cap())
    if (tag === 'laptop') {
      const tops = await frames.evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)))
      check('laptop: the frames share a row', new Set(tops).size === 1, tops.join(' '))
      check('laptop: the pager sits on the meta line', await page.locator('.read .meta .rnav').count() === 1)
    }
    await page.screenshot({ path: `${OUT}/v395-${tag}-questions-${sfx}.png` })
    // ‹ › and the arrow keys move the stage without picking.
    await v.locator('.av-nav.next').click()
    check(`${tag}: › moves to the next option`, await cap() === 'C', await cap())
    await page.keyboard.press('ArrowLeft')
    check(`${tag}: ArrowLeft moves back`, await cap() === 'B', await cap())
    check(`${tag}: moving picks nothing`, await frames.locator('xpath=self::*[contains(@class, " on")]').count() === 0)
    // The Report tab shows the ask's own document.
    await v.locator('.av-tabs [role=tab]', { hasText: 'Report' }).click()
    await page.waitForSelector('.av-report h1, .av-report h2', { timeout: 3000 }).catch(() => {})
    check(`${tag}: Report shows the brief`, (await v.locator('.av-report').innerText().catch(() => '')).includes('Home hero status line'))
    check(`${tag}: no stage under Report`, await v.locator('.av-stage').count() === 0)
    await page.screenshot({ path: `${OUT}/v395-${tag}-report-${sfx}.png` })
    await v.locator('.av-tabs [role=tab]', { hasText: 'Questions' }).click()

    // A click on the stage opens the pop-up.
    await v.locator('.av-img').click()
    const z = page.locator('.imgv.bz')
    check(`${tag}: a click on the stage opens the pop-up`, await z.count() === 1)
    check(`${tag}: no Fit or 1:1 toggle`, await z.locator('button', { hasText: /^(Fit|1:1)$/ }).count() === 0)
    await page.waitForTimeout(300)
    const im = z.locator('.bz-box img')
    const rect = () => im.evaluate((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), x: Math.round(r.left), y: Math.round(r.top), b: Math.round(r.bottom) } })
    const pct = async () => Number((await z.locator('.bz-pct').innerText()).replace('%', ''))
    const fit = await rect()
    check(`${tag}: the pop-up opens at fit`, fit.w > 0 && fit.w <= w && fit.b <= h && await z.locator('.bz-reset').isDisabled(), `${fit.w} wide, ${await pct()}%`)
    if (tag === 'laptop') {
      const box = await z.locator('.bz-box').boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 200)
      await page.waitForTimeout(100)
      const small = await rect()
      check('laptop: the wheel zooms out below fit', small.w < fit.w * 0.5, `${small.w} < ${fit.w}`)
      for (let k = 0; k < 24; k++) await page.mouse.wheel(0, -200)
      await page.waitForTimeout(100)
      check('laptop: the wheel zooms in past 100%', await pct() > 100, `${await pct()}%`)
      const a = await rect()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2 - 150, box.y + box.height / 2 - 90, { steps: 6 })
      await page.mouse.up()
      const b = await rect()
      check('laptop: a drag pans', Math.abs(b.x - a.x + 150) < 4 && Math.abs(b.y - a.y + 90) < 4, `${b.x - a.x}, ${b.y - a.y}`)
      await z.locator('.bz-reset').click()
      const r = await rect()
      check('laptop: Reset returns to fit', Math.abs(r.w - fit.w) <= 1 && Math.abs(r.x - fit.x) <= 1, `${r.w} vs ${fit.w}`)
      await page.screenshot({ path: `${OUT}/v395-laptop-popup-${sfx}.png` })
    }
    const before = await z.locator('.bz-n').innerText()
    await page.keyboard.press('ArrowRight')
    const after = await z.locator('.bz-n').innerText()
    check(`${tag}: ArrowRight in the pop-up moves to the next option`, before !== after, `${before} → ${after}`)
    await z.locator('.bz-nav.prev').click()
    check(`${tag}: ‹ in the pop-up moves back`, await z.locator('.bz-n').innerText() === before)
    if (tag === 'laptop') {
      // A tab only moves; Pick C in the pop-up marks it, its comment stays with C.
      await z.locator('.bz-tabs button').nth(2).click()
      check('laptop: a pop-up tab moves without picking', await z.locator('.bz-tabs button.on').count() === 0)
      await z.locator('.bz-pick button', { hasText: 'Pick C' }).click()
      check('laptop: Pick C in the pop-up marks it', await z.locator('.bz-pick button[aria-checked="true"]').count() === 1 && await z.locator('.bz-tabs button.on').innerText() === 'C')
      await z.locator('.bz-pick .bcm').fill('zoom comment on C')
      await page.screenshot({ path: `${OUT}/v395-laptop-popup-picked-${sfx}.png` })
    }
    await page.keyboard.press('Escape')
    await z.waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
    check(`${tag}: Esc closes the pop-up, the ask stays`, await z.count() === 0 && await page.locator('.bstage').count() === 1)
    if (tag === 'phone') {
      // The phone answers like the laptop: a tap on a frame picks, the bar takes the comment and Approve.
      await frames.nth(1).click()
      check('phone: a frame tap moves the stage and picks', await cap() === 'B' && await frames.nth(1).evaluate((e) => e.classList.contains('on')))
      await page.locator('.av-bar .bcm').fill('phone comment on B')
      const approve = page.locator('.av-bar button', { hasText: 'Approve' })
      check('phone: Approve is enabled', await approve.isEnabled())
      await page.screenshot({ path: `${OUT}/v395-phone-picked-${sfx}.png` })
      await page.screenshot({ path: `${OUT}/v395-phone-questions-full-${sfx}.png`, fullPage: true })
      await approve.click()
      const done = await page.waitForSelector('.bstage.done .bdone', { timeout: 6000 }).then(() => true, () => false)
      const txt = await page.locator('.bdone').innerText().catch(() => '')
      check('phone: Approve shows the decision with the comment', done && txt.includes('B, ') && txt.includes('phone comment on B'), txt.replace(/\s+/g, ' '))
    }
    if (tag === 'laptop') {
      const approve = page.locator('.av-bar button', { hasText: 'Approve' })
      check('laptop: the pop-up pick shows on frame C', await frames.nth(2).evaluate((e) => e.classList.contains('on')))
      check('laptop: the bar holds the comment on C', await page.locator('.av-bar .bcm').inputValue() === 'zoom comment on C')
      // A click on frame B moves the stage there and swaps the pick in single mode.
      await frames.nth(1).click()
      check('laptop: a frame click moves the stage and picks', await cap() === 'B' && await frames.nth(1).evaluate((e) => e.classList.contains('on')) && !await frames.nth(2).evaluate((e) => e.classList.contains('on')))
      await page.waitForTimeout(3500)
      check('laptop: nothing sends on its own', await page.locator('.bstage.done').count() === 0 && await approve.isEnabled())
      await page.locator('.av-bar .bcm').fill('thinner bar')
      await page.locator('.av-bar .inote[aria-label="General note"]').fill('ship it')
      check('laptop: the bar sums the answer', (await page.locator('.av-bar .asum').innerText()).includes('1 note'), await page.locator('.av-bar .asum').innerText())
      await page.screenshot({ path: `${OUT}/v395-laptop-picked-${sfx}.png` })
      const bar = await approve.boundingBox()
      check('laptop: Approve is in view without scrolling', !!bar && bar.y + bar.height <= h, bar && Math.round(bar.y))
      await approve.click()
      const done = await page.waitForSelector('.bstage.done .bdone', { timeout: 6000 }).then(() => true, () => false)
      const txt = await page.locator('.bdone').innerText().catch(() => '')
      check('laptop: Approve shows the decision with the comments and the note', done && txt.includes('B, ') && txt.includes('B: thinner bar') && txt.includes('ship it') && txt.includes('zoom comment on C'), txt.replace(/\s+/g, ' '))
      check('laptop: no pick controls once answered', await page.locator('.bstage [role=radio], .av-bar').count() === 0)
      await page.screenshot({ path: `${OUT}/v395-laptop-answered-${sfx}.png` })
    }
    // An answered ask opened from its link reads as its decision.
    await page.goto(`${base}/inbox?item=${encodeURIComponent('ask/20261109-rail-density')}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.bdone', { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
    const t2 = await page.locator('.bdone').innerText().catch(() => '')
    check(`${tag}: an answered ask shows the answered view`, t2.includes('B, Labelled') && t2.includes('Keep the counts'), t2.replace(/\s+/g, ' '))
    const fits = await page.locator('.bdone').evaluate((e) => [...e.querySelectorAll('*')].every((c) => c.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1)).catch(() => false)
    check(`${tag}: the decision stays inside its banner`, fits)
    await page.screenshot({ path: `${OUT}/v395-${tag}-answered-link-${sfx}.png`, fullPage: true })
    // Reports read in the same viewer shell: the meta line, the Report tab, the note as the page.
    if (tag === 'laptop') {
      await page.goto(`${base}/reports`, { waitUntil: 'networkidle' })
      await page.waitForSelector('.rp-read', { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(300)
      const rd = await page.locator('.rp-read').evaluate((e) => ({ tab: e.querySelector('.av-tabs [aria-selected="true"]')?.textContent, meta: !!e.querySelector('.rp-ml .og-tag'), foot: !!e.querySelector('.rp-foot') })).catch(() => ({}))
      check('laptop: the Reports reader uses the viewer shell', rd.tab === 'Report' && rd.meta && !rd.foot, JSON.stringify(rd))
      await page.screenshot({ path: `${OUT}/v395-laptop-reports-${sfx}.png` })
      // A doc approval reads in the viewer: Report and Files tabs, the note and the two verbs on one bar.
      await page.goto(`${base}/inbox?item=${encodeURIComponent('20261109-build-mr-pipeline-badge/v1')}`, { waitUntil: 'networkidle' })
      await page.waitForSelector('.av-report', { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(300)
      const ap = await page.locator('.read').evaluate((e) => ({
        tabs: [...e.querySelectorAll('.av-tabs button')].map((b) => b.textContent),
        ctx: [...e.querySelectorAll('.sh')].some((h) => h.textContent === 'Context'),
        bar: [...e.querySelectorAll('.av-bar .btnrow .btn')].map((b) => b.textContent),
        note: e.querySelector('.av-bar .inote')?.getAttribute('placeholder'),
      })).catch(() => ({}))
      check('laptop: a doc approval reads in the viewer with Request changes then Approve',
        ap.tabs?.[0] === 'Report' && !ap.ctx && ap.bar?.join('|') === 'Request changes|Approve' && ap.note === 'Note (optional), sent with the answer', JSON.stringify(ap))
      await page.screenshot({ path: `${OUT}/v395-laptop-approval-${sfx}.png` })
    }
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
