// Budget ends (item_486) on fixture data, gundam dark, butler chat folded: the Ops rows and the
// run detail of a paused run, a run done over budget and a failed one, then the Desk detail of the
// paused run and mission (Continue and Cancel, no Retry) and of the mission done over budget.
// On the phone, the Desk row done over budget must show its spend and cap uncut, on a second
// line when the row is long.
// Usage: node scripts/budget-end-shots.mjs <out_dir>   (exits 1 on a failed check)
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const out = process.argv[2]
if (!out) { console.error('usage: budget-end-shots.mjs <out_dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const PORT = Number(process.env.SHOTS_PORT) || 4331
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (n, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${got ? ` (${got})` : ''}`); if (!pass) failed.push(n) }
const text = (l) => l.innerText().then((t) => t.replace(/\s+/g, ' ').trim(), () => '')
const browser = await chromium.launch()
try {
  for (const [size, [w, h], touch] of [['laptop', [1440, 900], false], ['phone', [390, 844], true]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch, reducedMotion: 'reduce' })
    await ctx.addInitScript(() => {
      localStorage.setItem('nest.theme', 'gundam'); localStorage.setItem('nest.mode', 'dark')
      localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded')
    })
    const page = await ctx.newPage()
    for (const [title, tag, label] of [['item-90-cards', 'PAUS', 'paused: budget'], ['budget-research', 'DONE', 'done, over budget $5.02 of $5'], ['item-87-tick', 'FAIL', 'failed']]) {
      await page.goto(base + '/ops', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      if (size === 'phone') await page.locator('.og-tabs [role="tab"]').filter({ hasText: 'Lanes' }).click()
      const row = page.locator('.og-lr').filter({ hasText: title }).first()
      check(`${size} ${title} is ${tag}`, (await text(row)).startsWith(tag), await text(row))
      await row.click()
      await page.waitForTimeout(1500)
      const all = await text(page.locator('body'))
      check(`${size} ${title} detail says ${label}`, all.toLowerCase().includes(label))
      check(`${size} ${title} detail shows the spend of its kind`, /Recent task runs: \d+/i.test(all))
      await page.screenshot({ path: `${out}/ops-${title}-${size}.png` })
    }
    if (size === 'laptop') {
      for (const [title, label] of [['usage chart', 'paused: budget'], ['Add the export page', 'paused: budget'], ['Docs', 'over budget']]) {
        await page.goto(base + '/desk', { waitUntil: 'networkidle' })
        const row = page.locator('.dk button, .dk [role="button"]').filter({ has: page.getByText(title, { exact: true }) }).first()
        await row.click({ timeout: 5000 })
        await page.waitForTimeout(1500)
        const all = await text(page.locator('.dk'))
        check(`desk ${title} says ${label}`, all.includes(label))
        const btns = await page.locator('.dk button').allInnerTexts()
        const has = (t) => btns.some((b) => b.trim().startsWith(t))
        if (label.startsWith('paused')) check(`desk ${title} has Continue and Cancel, no Retry`, has('Continue') && has('Cancel') && !has('Retry'))
        await page.screenshot({ path: `${out}/desk-${title.replaceAll(' ', '-')}.png` })
      }
    }
    if (size === 'phone') {
      // The longer rows are the fixture row with another project, or nested as a child.
      for (const [name, project, child, lines] of [['cr-0w', 'cr-0w', false, 1], ['lambda', 'lambda', false, 2], ['child', 'cr-0w', true, 2], ['circle-web-app', 'circle-web-app', false, 2]]) {
        await page.goto(base + '/desk?pane=done', { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts.ready)
        const row = page.locator('.dk .mrow.unit').filter({ has: page.getByText('Docs', { exact: true }) }).first()
        const fit = await row.evaluate((el, [project, child]) => {
          const sub = el.querySelector('.sub')
          sub.querySelector('.kw').nextSibling.textContent = project
          el.classList.toggle('child', child)
          const over = sub.querySelector('.c-n')
          const box = sub.getBoundingClientRect()
          const rects = over.getClientRects()
          const edge = Math.min(box.right, sub.closest('.ti').getBoundingClientRect().right)
          return {
            text: over.textContent, spare: Math.round((edge - rects[0].right) * 10) / 10, pieces: rects.length,
            cut: sub.scrollWidth - sub.clientWidth, lines: Math.round(box.height / parseFloat(getComputedStyle(sub).lineHeight)),
          }
        }, [project, child])
        const whole = fit.text === 'over $5.02 of $5' && fit.pieces === 1 && fit.spare >= 0 && fit.cut <= 0
        check(`desk phone ${name} row text is uncut${lines ? ` on ${lines} line(s)` : ''}`, whole && (!lines || fit.lines === lines), JSON.stringify(fit))
        await row.screenshot({ path: `${out}/desk-row-${name}-phone.png` })
      }
    }
    await ctx.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
