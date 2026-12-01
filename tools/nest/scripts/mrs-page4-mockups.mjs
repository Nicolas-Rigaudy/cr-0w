// Renders mockups/mrs-page4.html (item_314 round 4, one MR page) to PNGs: option x state x size x mode.
// Usage: node scripts/mrs-page4-mockups.mjs <out-dir>
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')
const here = path.dirname(fileURLToPath(import.meta.url))
const src = path.join(here, 'mockups', 'mrs-page4.html')
const out = process.argv[2]
if (!out) { console.error('usage: mrs-page4-mockups.mjs <out-dir>'); process.exit(2) }
mkdirSync(out, { recursive: true })
const SIZES = { laptop: { width: 1600, height: 1000 }, phone: { width: 430, height: 932 } }
const browser = await chromium.launch({ headless: true })
for (const v of ['A', 'B']) for (const s of ['back', 'findings']) for (const f of Object.keys(SIZES)) for (const m of ['dark', 'light']) {
  const ctx = await browser.newContext({ viewport: SIZES[f], deviceScaleFactor: f === 'phone' ? 2 : 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`file://${src}?${new URLSearchParams({ v, s, f, m })}`)
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(300)
  if (errors.length) throw new Error(errors.join('; '))
  const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
  if (over) console.log(`horizontal overflow: ${v}-${s}-${f}-${m}`)
  await page.screenshot({ path: path.join(out, `page4-${v}-${s}-${f}-${m}.png`), fullPage: true })
  await ctx.close()
}
await browser.close()
console.log(`done: ${out}`)
