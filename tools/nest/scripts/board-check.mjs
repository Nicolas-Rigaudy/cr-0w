// Board check: layout and theme faults on a Nest design board, before the owner sees it.
// Usage: node tools/nest/scripts/board-check.mjs <route> [inject.js,inject.js...] [--root=.q9] [--size=1440x900]
//          [--theme=gundam:dark] [--out=board.png] [--except=board.json] [--port=4319]
//        node tools/nest/scripts/board-check.mjs --self-test
// Injected files run in order in the page, as shoot.mjs does. --root limits the check to the board element.
// --except is a JSON list of { "rule", "match", "why" }: a fault whose line holds `match` is listed as an
// exception and does not fail the check. Exit 1 on any other theme fault. Layout findings are printed only.
// The same check runs on the page before the injection: a fault the live page already has on the same kind of
// element is counted as live, not as a fault of the board.
// Runs vite dev on fixtures (SHOTS_PORT, default 4319). Never opens a visible window.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
// cdx runs with a sandboxed HOME: the browser lives in the real home cache (as shots.mjs).
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const args = process.argv.slice(2)
const opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d
const selfTest = args.includes('--self-test')
const [route = selfTest ? '/desk' : undefined, inject = ''] = args.filter((a) => !a.startsWith('--'))
if (!route) {
  console.error('usage: board-check.mjs <route> [inject.js,...] [--root=sel] [--size=WxH] [--theme=gundam:dark] [--out=x.png] [--except=x.json]')
  process.exit(2)
}
const here = (f) => fileURLToPath(new URL(f, import.meta.url))
const [w, h] = opt('size', '1440x900').split('x').map(Number)
const [theme, mode = 'dark'] = opt('theme', 'gundam:dark').split(':')
const except = opt('except') ? JSON.parse(readFileSync(opt('except'), 'utf8')) : []
const sources = selfTest ? [] : inject.split(',').filter(Boolean).map((f) => readFileSync(f, 'utf8'))

const PORT = Number(opt('port', process.env.SHOTS_PORT)) || 4319
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) {
  console.error(`port ${PORT} is busy. Pass --port=<free port>.`)
  process.exit(2)
}
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: here('..'), detached: true })
let code = 0
let browser
try {
  for (let i = 0; i < 100; i++) {
    try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) }
  }
  browser = await chromium.launch({ headless: true })
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, timezoneId: 'Europe/Paris' })
  await ctx.addInitScript(([t, m]) => {
    localStorage.setItem('nest.theme', t); localStorage.setItem('nest.mode', m)
    localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded')
  }, [theme, mode])
  const page = await ctx.newPage()
  await page.goto(base + route, { waitUntil: 'networkidle' })
  await page.waitForSelector('html:not([data-boot])', { timeout: 15000 }).catch(() => {})
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(900)
  // Style elements added from here on belong to the board: their tokens do not widen the theme.
  await page.evaluate(() => new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeName === 'STYLE') n.dataset.board = '1' }).observe(document, { childList: true, subtree: true }))
  await page.evaluate(readFileSync(here('board-audit.js'), 'utf8'))
  const live = sources.length ? await page.evaluate(() => window.THEME_AUDIT('body')) : []
  if (sources.length) { await page.evaluate(sources.join('\n')); await page.waitForTimeout(400) }
  if (selfTest) code = await runSelfTest(page)
  else code = await check(page, live)
} finally {
  await browser?.close()
  try { process.kill(-server.pid) } catch { /* vite already gone */ }
}
process.exit(code)

async function check(page, live) {
  const root = opt('root', 'body')
  if (!(await page.locator(root).count())) { console.error(`no element matches --root=${root}`); return 2 }
  if (opt('out')) await page.screenshot({ path: opt('out') })
  const known = new Set(live.flatMap((f) => Object.keys(f.on).map((at) => `${f.rule} ${f.what} ${at}`)))
  let onLive = 0
  const faults = (await page.evaluate((r) => window.THEME_AUDIT(r), root)).map((f) => {
    const on = Object.entries(f.on).filter(([at]) => !known.has(`${f.rule} ${f.what} ${at}`))
    if (!on.length) onLive++
    return { rule: f.rule, on, line: `${f.rule} ${f.what} (${on.reduce((n, [, x]) => n + x.n, 0)}x, e.g. ${on.slice(0, 2).map(([, x]) => x.eg).join(' | ')})` }
  }).filter((f) => f.on.length)
  const why = (f) => except.find((x) => x.rule === f.rule && f.line.includes(x.match))?.why
  const bad = faults.filter((f) => !why(f)), ok = faults.filter(why)
  console.log(`THEME ${bad.length} fault(s), ${ok.length} exception(s), ${onLive} already on the live page`)
  for (const f of bad) console.log(`  ${f.line}`)
  for (const f of ok) console.log(`  exception: ${f.line}. ${why(f)}`)
  console.log(await page.evaluate((r) => window.AUDIT(r), root))
  return bad.length ? 1 : 0
}

// Each case is a small board: the rules it must report, and nothing else.
async function runSelfTest(page) {
  const cases = JSON.parse(readFileSync(here('../fixtures/board-audit.json'), 'utf8'))
  let failed = 0
  for (const c of cases) {
    const got = await page.evaluate((html) => {
      document.getElementById('board-test')?.remove()
      const d = document.createElement('div'); d.id = 'board-test'
      d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:var(--bg);color:var(--fg);font:400 14px var(--font-body)'
      d.innerHTML = html; document.body.appendChild(d)
      return window.THEME_AUDIT('#board-test')
    }, c.html)
    const rules = [...new Set(got.map((f) => f.rule))].sort(), want = [...c.want].sort()
    const pass = rules.join() === want.join()
    if (!pass) failed++
    console.log(`${pass ? 'ok  ' : 'FAIL'} ${c.name}${pass ? '' : `: want [${want}], got ${JSON.stringify(got)}`}`)
  }
  console.log(failed ? `${failed} of ${cases.length} failed` : `${cases.length} cases pass`)
  return failed ? 1 : 0
}
