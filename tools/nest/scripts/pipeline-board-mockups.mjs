// Renders mockups/pipeline-board.html (MR Pipeline tab options) to PNGs: now, A, B, C at laptop and phone,
// plus a side-by-side board per size and 2x zoom crops of each pipeline plate for the contrast check.
// Usage: node scripts/pipeline-board-mockups.mjs <out-dir> [variants, default now,A,B,C]
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')
const here = path.dirname(fileURLToPath(import.meta.url))
const src = path.join(here, 'mockups', 'pipeline-board.html')
const out = process.argv[2]
const VARS = (process.argv[3] || 'now,A,B,C').split(',')
if (!out) { console.error('usage: pipeline-board-mockups.mjs <out-dir>'); process.exit(2) }
mkdirSync(path.join(out, 'zoom'), { recursive: true })

const SIZES = { laptop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }
const browser = await chromium.launch({ headless: true })
for (const f of Object.keys(SIZES)) for (const v of VARS) {
  const ctx = await browser.newContext({ viewport: SIZES[f], deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`file://${src}?v=${v}&f=${f}`)
  await page.waitForTimeout(600)
  if (errors.length) throw new Error(`${v}-${f}: ${errors.join('; ')}`)
  await page.screenshot({ path: path.join(out, `pipeline-${v}-${f}.png`), fullPage: true })
  await ctx.close()
  const z = await browser.newContext({ viewport: SIZES[f], deviceScaleFactor: 2 })
  const zp = await z.newPage()
  await zp.goto(`file://${src}?v=${v}&f=${f}`)
  await zp.waitForTimeout(600)
  await zp.locator('.pn.sec').screenshot({ path: path.join(out, 'zoom', `pipeline-${v}-${f}.png`) })
  await z.close()
}
// one board per option: laptop and phone side by side, with the option's one-line idea
const IDEA = {
  now: 'Today: one box per job in a single row. 27 jobs share 940px.',
  A: 'A. Stage columns: one column per stage, jobs stacked under it. Scrolls sideways past 4 stages.',
  B: 'B. Stage strip: one box per stage with a tick per job. The running or failed stage opens its jobs below.',
  C: 'C. Grouped list: one row per stage with a job bar. Running and failed stages unfold their jobs.',
  B1: 'B1. Rail: one line, a square node per stage with its state glyph. The open stage gets a filled column and a notch.',
  B2: 'B2. Track: one block per job, grouped by stage, segment width follows the job count. Time axis under it.',
  B3: 'B3. Segmented: stages as one segmented bar with meter ticks. The open stage is the raised segment.',
}
for (const v of VARS) {
  const ctx = await browser.newContext({ viewport: { width: 1900, height: 900 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const img = f => `pipeline-${v}-${f}.png`
  const html = path.join(path.resolve(out), `board-${v}.html`)
  writeFileSync(html, `<body style="margin:0;background:#0a0a0c;color:#ecebe6;font:600 22px 'Barlow Condensed',sans-serif">
    <div style="padding:16px 24px">${IDEA[v]}</div>
    <div style="display:flex;gap:24px;align-items:flex-start;padding:0 24px 24px"><img src="${img('laptop')}" style="width:1440px"><img src="${img('phone')}" style="width:390px"></div></body>`)
  await page.goto(`file://${html}`)
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(out, `board-${v}.png`), fullPage: true })
  await ctx.close()
  rmSync(html)
}
await browser.close()
console.log(`done: ${out}`)
