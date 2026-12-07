// Render the Inbox visual pick mockups (scripts/mockups/inbox-pick.html, req_082 AC7) to PNG.
// Usage: node tools/nest/scripts/inbox-pick-mockups.mjs <out_dir> <board_a.png> <board_b.png>
// Writes one frame per variant and state, then board-<A|B>.png: zoom view, stage, picked, answered and phone, labelled.
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const [out, a, b] = process.argv.slice(2)
if (!out || !a || !b) {
  console.error('usage: node tools/nest/scripts/inbox-pick-mockups.mjs <out_dir> <board_a.png> <board_b.png>')
  process.exit(2)
}
const src = resolve(dirname(fileURLToPath(import.meta.url)), 'mockups/inbox-pick.html')
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const shots = {}
async function shot(v, s) {
  const phone = s === 'phone'
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 } })
  const q = new URLSearchParams({ v, s, a: `file://${resolve(a)}`, b: `file://${resolve(b)}` })
  await page.goto(`file://${src}?${q}`)
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(300)
  const file = resolve(out, `${v}-${s}.png`)
  await page.screenshot({ path: file })
  await page.close()
  shots[`${v}-${s}`] = file
}
for (const v of ['A', 'B']) for (const s of ['zoom', 'stage', 'picked', 'answered', 'phone']) await shot(v, s)

const TITLE = { A: 'A · Zoom = one board at a time, letter tabs and arrows, Choose in the footer', B: 'B · Zoom = both boards side by side, linked zoom, Choose above each' }
const CAP = { zoom: '1 · Click a board: zoom view', stage: '2 · Ask open: both boards, one Choose per board', picked: '3 · After Choose: 3 s undo, then sends', answered: '4 · Answered: decision first, no Pick', phone: '5 · Phone: read only' }
const img = (n) => `data:image/png;base64,${readFileSync(shots[n]).toString('base64')}`
const fig = (v, s, w) => `<figure style="margin:0;display:flex;flex-direction:column;gap:8px"><figcaption style="font:600 22px 'Barlow Condensed',sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#b4b3ba">${CAP[s]}</figcaption><img src="${img(`${v}-${s}`)}" width="${w}" style="border:1px solid #2e2e34"></figure>`
for (const v of ['A', 'B']) {
  const page = await browser.newPage({ viewport: { width: 2960, height: 1000 } })
  await page.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&display=swap">
<body style="margin:0;background:#0d0d0f;padding:28px;display:flex;flex-direction:column;gap:24px">
<div style="font:700 40px 'Barlow Condensed',sans-serif;letter-spacing:.04em;color:#ecebe6">${TITLE[v]}</div>
<div style="display:flex;gap:24px;align-items:flex-start">${fig(v, 'zoom', 1440)}${fig(v, 'stage', 1440)}</div>
<div style="display:flex;gap:24px;align-items:flex-start">${fig(v, 'picked', 1150)}${fig(v, 'answered', 1150)}${fig(v, 'phone', 560)}</div></body>`)
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(400)
  const file = resolve(out, `board-${v}.png`)
  await page.screenshot({ path: file, fullPage: true })
  await page.close()
  console.log(file)
}
await browser.close()
