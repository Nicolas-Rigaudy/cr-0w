// Headless check of design boards on a crow ask (item_350): one board at a time on the stage,
// thumbs (laptop) or the letter segment (phone) change it, a click flips, zoom opens full screen, a pick
// and a note go through Review answer and Send, then the row leaves (fixtures).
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
const shown = (page) => page.locator('.gstage .shot .lt, .stage .shot .lt').first().innerText().catch(() => '')
const rowGone = async (page) => {
  // Gone from the open rows: on the laptop it moves to Done today, marked answered.
  const open = page.locator('span.t, h2.rt', { hasText: 'Home hero' }).filter({ hasNotText: 'answered' })
  for (let i = 0; i < 25; i++) {
    const done = await page.locator(':is(a, button, li, div)', { hasText: /Home hero[\s\S]*answered/ }).count()
    if (await page.locator('h2.rt', { hasText: 'Home hero' }).count() === 0 && (done > 0 || await open.count() === 0)) return true
    await page.waitForTimeout(200)
  }
  return false
}
const browser = await chromium.launch({ channel: 'chromium' })
try {
  for (const [tag, w, h] of [['laptop', 1440, 900], ['phone', 368, 812]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); if (m) localStorage.setItem('nest.mode', m) }, [THEME, MODE])
    await page.goto(`${base}/inbox?item=${encodeURIComponent(ID)}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.bpick', { timeout: 5000 }).catch(() => {})
    const thumbs = page.locator('.gstage .thumb')
    check(`${tag}: four boards to choose from`, await thumbs.count() === 4, await thumbs.count())
    check(`${tag}: the recommended board shows first`, /B/.test(await shown(page)), await shown(page))
    check(`${tag}: pick row under the stage`, await page.locator('.bpick button', { hasText: 'Pick B' }).count() === 1)
    await page.screenshot({ path: `${OUT}/boards-${tag}-${THEME}${MODE && '-' + MODE}.png` })
    // Thumb or segment letter, then a click on the shot flips to the next board.
    await thumbs.nth(2).click()
    check(`${tag}: a thumb changes the board`, /C/.test(await shown(page)), await shown(page))
    await page.locator('.gstage .shot').click()
    check(`${tag}: a click flips`, /D/.test(await shown(page)), await shown(page))
    // Zoom opens the board full screen in fit; 1:1 shows real pixels, a drag pans, Esc closes.
    await page.locator('.gstage .zoomb').click()
    const v = page.locator('.imgv')
    check(`${tag}: zoom opens the board full screen`, await v.count() === 1 && (await page.locator('.imgv-n').innerText()).includes('Option D'))
    const fit = await page.locator('.imgv-c img').evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.bottom)] }).catch(() => [0, 0])
    check(`${tag}: fit shows the whole board`, fit[0] > 0 && fit[0] <= w && fit[1] <= h, `${fit[0]} wide, bottom ${fit[1]}`)
    await page.screenshot({ path: `${OUT}/boards-${tag}-zoom-fit-${THEME}${MODE && '-' + MODE}.png` })
    await page.locator('.imgv-seg button', { hasText: '1:1' }).click()
    const [nw, cw] = await page.locator('.imgv-c img').evaluate((e) => [e.naturalWidth, Math.round(e.getBoundingClientRect().width)]).catch(() => [0, 0])
    check(`${tag}: 1:1 shows the board's own pixels`, nw === 2000 && cw === 2000, `${nw} natural, ${cw} shown`)
    if (tag === 'laptop') {
      const box = await page.locator('.imgv-c').boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 - 300, box.y + box.height / 2 - 100, { steps: 5 }); await page.mouse.up()
      const sl = await page.locator('.imgv-c').evaluate((e) => e.scrollLeft)
      check(`${tag}: a drag pans`, sl > 200, sl)
    }
    await page.screenshot({ path: `${OUT}/boards-${tag}-zoom-${THEME}${MODE && '-' + MODE}.png` })
    await page.keyboard.press('Escape')
    await v.waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
    check(`${tag}: Esc closes, the board stays`, await v.count() === 0 && /D/.test(await shown(page)), await shown(page))
    // Pick B with a note, a note on unpicked D, then Review answer and Send.
    await page.locator('.bpick .inote[aria-label="Note on D"]').fill('rail too wide')
    await thumbs.nth(1).click()
    await page.locator('.bpick button', { hasText: 'Pick B' }).click()
    await page.locator('.bpick .inote[aria-label="Note on B"]').fill('bar a bit thinner')
    check(`${tag}: picked mark on the thumb`, (await thumbs.nth(1).innerText()).includes('✓'))
    await page.screenshot({ path: `${OUT}/boards-${tag}-picked-${THEME}${MODE && '-' + MODE}.png` })
    await page.locator('button', { hasText: 'Review answer' }).first().click()
    const dlg = await page.locator('[role="dialog"], dialog').first().innerText().catch(() => '')
    check(`${tag}: review lists the pick and both notes`, dlg.includes('bar a bit thinner') && dlg.includes('rail too wide'), dlg.replace(/\s+/g, ' ').slice(0, 160))
    await page.screenshot({ path: `${OUT}/boards-${tag}-review-${THEME}${MODE && '-' + MODE}.png` })
    await page.locator('button', { hasText: 'Send answer' }).first().click()
    check(`${tag}: answered ask leaves`, await rowGone(page))
    await page.screenshot({ path: `${OUT}/boards-${tag}-sent-${THEME}${MODE && '-' + MODE}.png` })
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
