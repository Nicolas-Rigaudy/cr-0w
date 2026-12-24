// Headless check of the Desk kind column (item_446) on the fixture dev server: every row shows its kind
// box, state cell and kind word, nothing overflows, and the kind colours read on the row behind them.
// Usage: SHOTS_PORT=4393 node scripts/desk-kind-check.mjs <out_dir>
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
// cdx runs with a sandboxed HOME: the browser lives in the real home cache (as shots.mjs).
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const PORT = Number(process.env.SHOTS_PORT) || 4393
const OUT = process.argv[2]
if (!OUT) { console.error('usage: desk-kind-check.mjs <out_dir>'); process.exit(2) }
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
mkdirSync(OUT, { recursive: true })
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got ? ` (${got})` : ''}`); if (!pass) failed.push(name) }

// Runs in the page: counts, overflow, and the lowest contrast per kind for text and icon.
function measure() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const cx = cv.getContext('2d', { willReadFrequently: true })
  // Paints the ancestors' background colours in order, then reads the pixel.
  const paint = (el, ink) => {
    const chain = []
    for (let e = el; e; e = e.parentElement) {
      // A gundam plate paints its fill in ::before, over its own edge colour.
      const pre = getComputedStyle(e, '::before')
      chain.unshift(getComputedStyle(e).backgroundColor, ...(e.matches('.deck') && pre.content !== 'none' ? [pre.backgroundColor] : []))
    }
    cx.clearRect(0, 0, 1, 1)
    for (const c of ink ? [...chain, ink] : chain) { cx.fillStyle = c; cx.fillRect(0, 0, 1, 1) }
    return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3)
  }
  const lum = (c) => c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0)
  const ratio = (el) => { const [a, b] = [lum(paint(el, getComputedStyle(el).color)), lum(paint(el))].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05) }
  const seen = (e) => e.getClientRects().length > 0
  const rows = [...document.querySelectorAll('.dk .mrow.unit, .dk .mrow.mrsum')].filter(seen)
  const low = {}
  for (const e of document.querySelectorAll('.dk .kc, .dk .kw, .dk .klegend > span')) {
    if (!seen(e)) continue
    const k = `${e.classList[0] ?? 'legend'}${e.className.match(/k-\w+/)?.[0].slice(1) ?? ''}`
    low[k] = Math.min(low[k] ?? 99, +ratio(e).toFixed(2))
  }
  return {
    rows: rows.length,
    boxes: rows.filter((r) => { const b = r.querySelector('.kc')?.getBoundingClientRect(); return b?.width === 22 && b.height === 22 }).length,
    cells: rows.filter((r) => { const b = r.querySelector('.ki')?.getBoundingClientRect(); return b?.width >= 9 && b.height >= 9 }).length,
    words: rows.filter((r) => r.matches('.mrsum') || r.querySelector('.kw')?.textContent).length,
    kinds: [...new Set(rows.map((r) => r.querySelector('.kc').className.slice(5)))],
    over: rows.filter((r) => r.scrollWidth > r.clientWidth + 1).length + (document.documentElement.scrollWidth > innerWidth ? 1 : 0),
    low,
  }
}

const browser = await chromium.launch()
const one = async (theme, mode, size, width, height) => {
  const tag = `${theme}-${mode} ${size}`
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); localStorage.setItem('nest.mode', m) }, [theme, mode])
  await page.goto(base + '/desk', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(3000)
  // The entry reveal is over once no ancestor of a row is see-through.
  const shown = await page.waitForFunction(() => {
    const rows = [...document.querySelectorAll('.dk .mrow.unit')].filter((r) => r.getClientRects().length)
    return rows.length > 0 && rows.every((r) => { for (let e = r; e; e = e.parentElement) if (+getComputedStyle(e).opacity < 1) return false; return true })
  }, null, { timeout: 15000 }).then(() => true, () => false)
  check(`${tag}: rows fully shown`, shown)
  const fold = page.getByRole('button', { name: /^fold/i }).first()
  if (await fold.isVisible().catch(() => false)) { await fold.click(); await page.waitForTimeout(500) }
  const m = await page.evaluate(measure)
  check(`${tag}: box, state cell and word on every row`, m.rows > 0 && m.boxes === m.rows && m.cells === m.rows && m.words === m.rows, `${m.rows} rows, ${m.boxes}/${m.cells}/${m.words}, ${m.kinds.join(' ')}`)
  check(`${tag}: no row overflows`, m.over === 0, String(m.over))
  // Text needs 4.5:1, an icon 3:1.
  const bad = Object.entries(m.low).filter(([k, v]) => v < (k.startsWith('kc') ? 3 : 4.5))
  check(`${tag}: contrast`, !bad.length, Object.entries(m.low).map(([k, v]) => `${k} ${v}`).join(', '))
  await page.screenshot({ path: `${OUT}/${theme}-${mode}-${size}.png` })
  await page.close()
}
try {
  const jobs = ['gundam', 'cyber', 'modern'].flatMap((t) => ['dark', 'light'].flatMap((m) => [[t, m, 'laptop', 1440, 900], [t, m, 'phone', 390, 844]]))
  // Four pages at a time.
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) await one(...j) }))
} finally {
  await browser.close()
  process.kill(-server.pid)
}
console.log(failed.length ? `${failed.length} failed` : 'all passed')
process.exit(failed.length ? 1 : 0)
