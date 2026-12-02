// Render the item_349 ask answer mockups (options A, B, C) to PNG.
// Usage: node tools/nest/scripts/ask-cards-mockups.mjs <mockups.html> <out_dir>
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const [src, out] = process.argv.slice(2)
if (!src || !out) {
  console.error('usage: node tools/nest/scripts/ask-cards-mockups.mjs <mockups.html> <out_dir>')
  process.exit(2)
}
const dir = resolve(out)
const SIZE = { laptop: { width: 1440, height: 900 }, phone: { width: 368, height: 812 } }
// [file suffix, form factor, step, full length]
const SHOTS = [
  ['phone', 'phone', 'answer'], ['phone-full', 'phone', 'answer', true], ['summary-phone', 'phone', 'summary'],
  ['laptop', 'laptop', 'answer'], ['done-phone', 'phone', 'done'],
]
const B_ONLY = [['notes-phone', 'phone', 'notes']]

mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ headless: true })
for (const v of ['A', 'B', 'C']) {
  for (const [name, f, s, full] of [...SHOTS, ...(v === 'B' ? B_ONLY : [])]) {
    const page = await browser.newPage({ viewport: SIZE[f], deviceScaleFactor: 2 })
    await page.goto(`file://${resolve(src)}?v=${v}&f=${f}&s=${s}${full ? '&h=full' : ''}`)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(200)
    const file = resolve(dir, `${v}-${name}.png`)
    await page.screenshot({ path: file, fullPage: !!full })
    console.log(file)
    await page.close()
  }
}
await browser.close()
