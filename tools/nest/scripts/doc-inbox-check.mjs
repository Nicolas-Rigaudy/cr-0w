// Headless check of the Inbox doc viewer (item_354), doc comments (item_351) on a review row, and
// crow asks with a Markdown doc or one image (item_352), on fixtures.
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
    check(`${tag}: crow block hidden`, !(await page.locator('.docv .docmd').innerText()).includes('```crow'))
    check(`${tag}: three tabs (md, pdf, lone png)`, await page.locator('.docv .doctabs button').count() === 3)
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

    // Comments (item_351): two paragraphs, one PDF page, then Ask for changes with a note.
    // The page and the main scroller (a wide card once pushed main sideways while the page stayed put).
    const noScroll = () => page.evaluate(() => [document.scrollingElement, document.querySelector('main')].every((e) => !e || e.scrollWidth <= e.clientWidth))
    await page.locator('.docv .doctabs button', { hasText: 'report.v1.md' }).click()
    await page.waitForSelector('.docv .dblk.c', { timeout: 5000 }).catch(() => {})
    check(`${tag}: no sideways scroll`, await noScroll())
    const comment = async (has, text) => {
      const b = page.locator('.docv .dblk.c', { hasText: has }).first()
      await b.click({ position: { x: 40, y: 8 } })
      await b.locator('.dadd').click()
      await page.locator('.docv textarea[aria-label="Comment"]').fill(text)
      return page.locator('.docv .dcm.ed')
    }
    let b = await comment('The MR row shows', 'Say which pipeline: the newest of the source branch.')
    await b.locator('button', { hasText: 'Add comment' }).click()
    check(`${tag}: first comment card`, await page.locator('.docv .dcm:not(.ed)').count() === 1)
    b = await comment('Should a', 'Grey, like the forge.')
    await b.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/doc-${tag}-comments.png` })
    await b.locator('button', { hasText: 'Add comment' }).click()
    check(`${tag}: second comment card`, await page.locator('.docv .dcm:not(.ed)').count() === 2)
    check(`${tag}: tab count`, /2/.test(await page.locator('.docv .doctabs button.on').innerText()))
    check(`${tag}: no sideways scroll with comments`, await noScroll())
    await page.screenshot({ path: `${OUT}/doc-${tag}-cards.png`, fullPage: false })
    await page.locator('.docv .doctabs button', { hasText: 'badge-spec.pdf' }).click()
    await page.locator('[aria-label="Page"]').fill('2')
    await page.locator('[aria-label="Page comment"]').fill('Amber reads as failed.')
    await page.locator('.dpadd button', { hasText: 'Add comment' }).click()
    check(`${tag}: page comment card`, await page.locator('.docv .dcm:not(.ed)').count() === 1)
    await page.locator('.docv').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/doc-${tag}-page.png` })
    const send = page.locator('button', { hasText: /^Ask for changes/ }).first()
    check(`${tag}: change button counts 3`, /3/.test(await send.innerText()), await send.innerText())
    await page.locator('input[placeholder="General note (optional)"]').fill('Good otherwise.')
    await send.click()
    await page.waitForFunction(() => globalThis.nestLastAnswer, null, { timeout: 5000 }).catch(() => {})
    const a = await page.evaluate(() => globalThis.nestLastAnswer)
    const t = a?.text ?? ''
    check(`${tag}: sent as change`, ['change', 'msg'].includes(a?.verb), a?.verb)
    check(`${tag}: answer text`, t.startsWith('Changes requested.') && t.includes('"The MR row shows') && t.includes('badge-spec.pdf page 2: Amber') && t.includes('Note: Good otherwise.'), JSON.stringify(t).slice(0, 160))
    await page.waitForTimeout(500)
    check(`${tag}: row leaves`, await page.locator('button.irow', { hasText: 'MR !231' }).count() === 0)

    // A crow ask with a Markdown attachment and no options (item_352): doc mode, answered with words.
    const answer = async (row) => {
      await page.goto(base + '/inbox', { waitUntil: 'networkidle' })  // the phone shows the reader, not the list, after a send
      await page.locator('button', { hasText: row }).first().click()
      await page.waitForSelector('.docv', { timeout: 5000 }).catch(() => {})
    }
    await answer('Plan for the Projects board')
    await page.waitForSelector('.docv .dblk.c', { timeout: 5000 }).catch(() => {})
    check(`${tag}: ask doc renders`, await page.locator('.docv .dblk.c').count() > 3)
    b = await comment('The MR row shows', 'Name the pipeline.')
    await b.locator('button', { hasText: 'Add comment' }).click()
    await page.locator('button', { hasText: /^Ask for changes/ }).first().click()
    await page.waitForFunction(() => globalThis.nestLastAnswer?.item?.includes('plan-doc'), null, { timeout: 5000 }).catch(() => {})
    let q = await page.evaluate(() => globalThis.nestLastAnswer)
    check(`${tag}: ask doc answer`, q?.verb === 'answer' && /^Changes requested\.\n1\. "The MR row shows/.test(q?.text ?? ''), JSON.stringify(q).slice(0, 160))
    // A lone image (a weekly slide) reads as a picture; the note carries the review.
    await answer('Weekly slide W49')
    await page.waitForSelector('.docv .docimg img', { timeout: 5000 }).catch(() => {})
    const img = page.locator('.docv .docimg img')
    check(`${tag}: slide image`, await img.count() === 1 && await img.evaluate((e) => e.complete && e.naturalWidth > 0))
    check(`${tag}: slide fits`, await noScroll() && await img.evaluate((e) => e.getBoundingClientRect().width <= e.closest('.docv').getBoundingClientRect().width + 1))
    await page.locator('.docv').scrollIntoViewIfNeeded()
    check(`${tag}: slide route`, (await page.locator('.route').allInnerTexts()).some((t) => t.includes('The note goes with the answer.')))
    await page.screenshot({ path: `${OUT}/doc-${tag}-slide.png` })
    await page.locator('input[placeholder="General note (optional)"]').fill('Shorter headline.')
    await page.locator('button', { hasText: /^Ask for changes/ }).first().click()
    await page.waitForFunction(() => globalThis.nestLastAnswer?.item?.includes('weekly-slide'), null, { timeout: 5000 }).catch(() => {})
    q = await page.evaluate(() => globalThis.nestLastAnswer)
    check(`${tag}: slide answer`, q?.text === 'Changes requested.\nNote: Shorter headline.', JSON.stringify(q).slice(0, 160))
    await page.close()
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch {}
}
process.exit(failed.length ? 1 : 0)
