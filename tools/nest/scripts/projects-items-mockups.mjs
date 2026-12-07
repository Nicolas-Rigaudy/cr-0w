// Render the Projects item-list mockups (scripts/mockups/projects-items.html, item_369) to PNG.
// Usage: node tools/nest/scripts/projects-items-mockups.mjs <out_dir> [project...]
// Reads `bin/crow-portfolio json` once and injects it, so every row is real data.
// Writes <out_dir>/filters-<A|B|C>-<laptop|phone>[-open].png, group-<flat|status|lane>-<laptop|phone>.png,
// other-<project>-laptop.png for each extra project, and one contact sheet per question.
// Never opens a visible window: headless chromium from playwright-core.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const [out, ...others] = process.argv.slice(2)
if (!out) {
  console.error('usage: node tools/nest/scripts/projects-items-mockups.mjs <out_dir> [project...]')
  process.exit(2)
}
const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const src = resolve(here, 'mockups/projects-items.html')
const data = JSON.parse(execFileSync(resolve(repo, 'bin/crow-portfolio'), ['json'], { cwd: repo, encoding: 'utf8', maxBuffer: 64 << 20 }))
const SIZE = { laptop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }
mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ headless: true })
const shots = {}
async function shot(name, f, q, pick = 'cr-0w') {
  const page = await browser.newPage({ viewport: SIZE[f] })
  await page.addInitScript((d) => { window.PORTFOLIO = d }, { ...data, pick })
  await page.goto(`file://${src}?f=${f}&${q}`)
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(250)
  const file = resolve(out, `${name}.png`)
  await page.screenshot({ path: file })
  await page.close()
  shots[name] = file
  console.log(file)
}

for (const v of ['A', 'B', 'C']) for (const f of ['laptop', 'phone']) await shot(`filters-${v}-${f}`, f, `v=${v}&g=flat`)
await shot('filters-B-phone-open', 'phone', 'v=B&g=flat&open=1')
await shot('filters-C-laptop-open', 'laptop', 'v=C&g=flat&open=1')
await shot('filters-C-phone-open', 'phone', 'v=C&g=flat&open=1')
for (const g of ['flat', 'status', 'lane']) for (const f of ['laptop', 'phone']) await shot(`group-${g}-${f}`, f, `v=A&g=${g}`)
for (const p of others) await shot(`other-${p}-laptop`, 'laptop', 'v=A&g=flat', p)

// Contact sheets: options side by side, laptop on top, phone frames below.
async function sheet(name, cols) {
  const page = await browser.newPage({ viewport: { width: 1440 * cols.length + 20 * (cols.length + 1), height: 900 } })
  const img = (n) => `data:image/png;base64,${readFileSync(shots[n]).toString('base64')}`
  const html = cols.map(([lap, ...phones]) => `<div style="display:flex;flex-direction:column;gap:20px"><img src="${img(lap)}" width="1440"><div style="display:flex;gap:20px">${phones.map((p) => `<img src="${img(p)}" width="390">`).join('')}</div></div>`).join('')
  await page.setContent(`<body style="margin:0;background:#0d0d0f;display:flex;gap:20px;padding:20px;align-items:flex-start">${html}</body>`)
  await page.waitForTimeout(300)
  const file = resolve(out, `${name}.png`)
  await page.screenshot({ path: file, fullPage: true })
  await page.close()
  console.log(file)
}
await sheet('sheet-filters', [
  ['filters-A-laptop', 'filters-A-phone'],
  ['filters-B-laptop', 'filters-B-phone', 'filters-B-phone-open'],
  ['filters-C-laptop', 'filters-C-phone', 'filters-C-phone-open'],
])
await sheet('sheet-grouping', ['flat', 'status', 'lane'].map((g) => [`group-${g}-laptop`, `group-${g}-phone`]))
await browser.close()
