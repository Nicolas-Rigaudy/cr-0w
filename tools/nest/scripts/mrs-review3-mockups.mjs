// Renders mockups/mrs-review3.html (item_300 round 3) to PNGs: every layout x state x size,
// the three verdict scorings (full page and a 2x crop of the verdict), and zoom crops for the contrast check.
// Usage: node scripts/mrs-review3-mockups.mjs <out-dir>  (PLAYWRIGHT_BROWSERS_PATH overrides the browser cache)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// cdx remaps HOME, so default to the real user cache before playwright reads it
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user','.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')
const here = path.dirname(fileURLToPath(import.meta.url))
const src = path.join(here, 'mockups', 'mrs-review3.html')
const out = process.argv[2]
if (!out) { console.error('usage: mrs-review3-mockups.mjs <out-dir>'); process.exit(2) }
mkdirSync(path.join(out, 'zoom'), { recursive: true })

const LAYOUTS = ['A', 'B', 'C']
const STATES = ['review', 'progress', 'edits', 'send', 'ci', 'threads', 'approved']
const SIZES = { laptop: { width: 1440, height: 900 }, phone: { width: 820, height: 900 } }
const url = q => `file://${src}?${new URLSearchParams(q)}`

const browser = await chromium.launch({ headless: true })
const shot = async (q, file, { scale = 1, crop } = {}) => {
  const ctx = await browser.newContext({ viewport: SIZES[q.f], deviceScaleFactor: scale })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url(q))
  await page.waitForTimeout(200)
  if (errors.length) throw new Error(`${file}: ${errors.join('; ')}`)
  const target = path.join(out, file)
  if (crop) await page.locator(crop).first().screenshot({ path: target })
  else await page.screenshot({ path: target, fullPage: true })
  // overflow check: anything wider than its box that does not scroll
  const over = await page.evaluate(() => [...document.querySelectorAll('.card,.th,.it,.move,.stg,.btn,.chk')]
    .filter(el => el.scrollWidth > el.clientWidth + 1 && !['auto', 'scroll'].includes(getComputedStyle(el).overflowX))
    .map(el => `${el.className}: ${(el.textContent || '').trim().slice(0, 40)}`))
  await ctx.close()
  if (over.length) console.log(`overflow ${file}\n  ${over.slice(0, 6).join('\n  ')}`)
  return target
}

for (const v of LAYOUTS) for (const s of STATES) for (const f of Object.keys(SIZES)) {
  await shot({ v, s, f, sc: '1' }, `review3-${v}-${s}-${f}.png`)
}
for (const sc of ['1', '2', '3']) {
  await shot({ v: 'B', s: 'review', f: 'laptop', sc }, `score${sc}-laptop.png`)
  await shot({ v: 'A', s: 'review', f: 'phone', sc }, `score${sc}-phone.png`)
  await shot({ v: 'B', s: 'review', f: 'laptop', sc }, `score${sc}-crop.png`, { scale: 2, crop: '.verd' })
}
// zoom crops for the contrast check
const Z = [['A', 'progress', '.th.you'], ['B', 'review', '.th.open'], ['C', 'send', '.card'], ['A', 'threads', '.th.rev'], ['C', 'review', '.dock'], ['B', 'edits', '.it.cur']]
for (const [v, s, sel] of Z) await shot({ v, s, f: 'laptop', sc: '1' }, `zoom/${v}-${s}.png`, { scale: 2, crop: sel })
await shot({ v: 'A', s: 'review', f: 'phone', sc: '1' }, 'zoom/A-review-phone.png', { scale: 2, crop: '.ph' })
await browser.close()
console.log(`done: ${out}`)
