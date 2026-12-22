// Board check: layout and theme faults on a Nest design board, before the owner sees it.
// Usage: node tools/nest/scripts/board-check.mjs <route> [inject.js,inject.js...] [--root=.q9] [--size=1440x900]
//          [--theme=gundam:dark] [--out=board.png] [--except=board.json] [--port=4319]
//        node tools/nest/scripts/board-check.mjs --self-test
// Injected files run in order in the page, as shoot.mjs does. --root limits the check to the board element.
// --except is a JSON list of { "rule", "match", "why" }: a fault whose line holds `match` is listed as an
// exception and does not fail the check. Exit 1 on any other theme fault. Layout findings are printed only.
// Without --root the same check runs on the page before the injection: a fault the live page already has on the
// same kind of element is listed as live and does not fail the check. With --root every fault counts.
// Exit 2 when the board changes nothing, matches no --root, or vite does not start.
// Runs vite dev on fixtures (SHOTS_PORT, default 4319). Never opens a visible window.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:net'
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
let code = 0
let browser, server
try {
  server = await startVite(PORT)
  browser = await chromium.launch({ headless: true })
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, timezoneId: 'Europe/Paris' })
  await ctx.addInitScript(([t, m]) => {
    localStorage.setItem('nest.theme', t); localStorage.setItem('nest.mode', m)
    localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded')
  }, [theme, mode])
  if (selfTest) code = await runSelfTest(ctx)
  else {
    const page = await openPage(ctx)
    const r = await runBoard(page, sources, opt('root'), opt('out'))
    console.log(r.text)
    code = r.code
  }
} catch (e) {
  console.error(e.message)
  code = 2
} finally {
  await browser?.close()
  stop(server)
}
process.exit(code)

function stop(proc) { try { process.kill(-proc.pid) } catch { /* vite already gone */ } }

// Starts vite and waits for it to answer. Throws with its output when it does not.
async function startVite(port) {
  const proc = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'], cwd: here('..'), detached: true })
  let said = '', gone = false
  for (const io of [proc.stdout, proc.stderr]) io.on('data', (d) => { said = (said + d).slice(-4000) })
  proc.on('error', (e) => { said += e.message; gone = true })
  proc.on('close', () => { gone = true })
  for (let i = 0; i < 100 && !gone; i++) {
    if (await fetch(`http://localhost:${port}`).then(() => true, () => false)) return proc
    await new Promise((r) => setTimeout(r, 200))
  }
  stop(proc)
  throw new Error(`vite did not start on port ${port}:\n${said.trim() || '(no output)'}`)
}

async function openPage(ctx) {
  const page = await ctx.newPage()
  await page.goto(base + route, { waitUntil: 'networkidle' })
  await page.waitForSelector('html:not([data-boot])', { timeout: 15000 }).catch(() => {})
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(900)
  // Nothing is read halfway through a fade. A zero duration keeps the end state of an entrance animation.
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important}' })
  await page.evaluate(readFileSync(here('board-audit.js'), 'utf8'))
  // What the live page changes on its own for a second is not the work of the board.
  await page.evaluate(() => {
    const b = window.__board = { phase: 'live', own: { childList: new WeakSet(), attributes: new WeakSet() }, n: 0, last: 0 }
    new MutationObserver((ms) => {
      for (const m of ms) {
        if (b.phase === 'live') b.own[m.type].add(m.target)
        if (b.phase !== 'board') continue
        // Style elements of the board, nested ones too: their tokens do not widen the theme.
        for (const n of m.addedNodes) if (n.nodeType === 1) for (const s of [n, ...n.querySelectorAll('style')]) if (s.nodeName === 'STYLE') s.dataset.board = '1'
        if (!b.own[m.type].has(m.target)) { b.n++; b.last = performance.now() }
      }
    }).observe(document, { childList: true, attributes: true, subtree: true })
  })
  await page.waitForTimeout(1200)
  await page.evaluate(() => { window.__board.phase = 'idle' })
  return page
}

// Injects the board and waits until the page has been still for a second. False when nothing changed.
async function draw(page, files) {
  await page.evaluate(() => { window.__board.phase = 'board' })
  await page.evaluate(files.join('\n'))
  await page.waitForFunction(() => window.__board.n && performance.now() - window.__board.last > 1000, null, { timeout: 6000, polling: 100 }).catch(() => {})
  return page.evaluate(() => window.__board.n > 0)
}

// Ends the animations a script started (the entrance, the target lock), which the style rule does not reach.
async function still(page) {
  await page.evaluate(() => { for (const a of document.getAnimations()) try { a.finish() } catch { a.cancel() } })
  await page.waitForTimeout(100)
}

async function runBoard(page, files, rootSel, out) {
  // With --root every fault in the board counts. Without it, those the live page already has are listed apart.
  await still(page)
  const live = files.length && !rootSel ? await page.evaluate(() => window.THEME_AUDIT('body')) : []
  if (files.length && !(await draw(page, files))) return { code: 2, text: 'the injected files changed nothing on the page' }
  const root = rootSel ?? 'body'
  if (!(await page.locator(root).count())) return { code: 2, text: `no element matches --root=${root}` }
  await still(page)
  if (out) await page.screenshot({ path: out })
  const known = new Set(live.flatMap((f) => Object.keys(f.on).map((at) => `${f.rule} ${f.what} ${at}`)))
  const line = (f, on) => `${f.rule} ${f.what} (${on.reduce((n, [, x]) => n + x.n, 0)}x, e.g. ${on.slice(0, 2).map(([, x]) => x.eg).join(' | ')})`
  const faults = [], onLive = []
  for (const f of await page.evaluate((r) => window.THEME_AUDIT(r), root)) {
    const mine = [], old = []
    for (const x of Object.entries(f.on)) (known.has(`${f.rule} ${f.what} ${x[0]}`) ? old : mine).push(x)
    if (mine.length) faults.push({ rule: f.rule, line: line(f, mine) })
    for (const x of old) onLive.push(line(f, [x]))
  }
  const why = (f) => except.find((x) => x.rule === f.rule && f.line.includes(x.match))?.why
  const bad = faults.filter((f) => !why(f)), ok = faults.filter(why)
  const text = [
    `THEME ${bad.length} fault(s), ${ok.length} exception(s), ${onLive.length} already on the live page`,
    ...bad.map((f) => `  ${f.line}`),
    ...ok.map((f) => `  exception: ${f.line}. ${why(f)}`),
    ...onLive.map((l) => `  live: ${l}`),
    await page.evaluate((r) => window.AUDIT(r), root),
  ].join('\n')
  return { code: bad.length ? 1 : 0, text }
}

// A case with `html` is a small board: the rules it must report, and nothing else.
// A case with `inject` runs as a board file on a fresh page: its exit code and what the output holds.
async function runSelfTest(ctx) {
  const cases = JSON.parse(readFileSync(here('../fixtures/board-audit.json'), 'utf8'))
  let failed = 0
  const report = (name, pass, detail) => { if (!pass) failed++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${pass ? '' : `: ${detail}`}`) }
  const page = await openPage(ctx)
  await page.evaluate(() => { window.__board.phase = 'board' })
  for (const c of cases.filter((x) => x.html)) {
    const got = await page.evaluate(async (html) => {
      document.getElementById('board-test')?.remove()
      const d = document.createElement('div'); d.id = 'board-test'
      d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:var(--bg);color:var(--fg);font:400 14px var(--font-body)'
      d.innerHTML = html; document.body.appendChild(d)
      await null // the observer tags the styles of the case first
      return window.THEME_AUDIT('#board-test')
    }, c.html)
    const rules = [...new Set(got.map((f) => f.rule))].sort(), want = [...c.want].sort()
    report(c.name, rules.join() === want.join(), `want [${want}], got ${JSON.stringify(got)}`)
  }
  await page.close()
  await Promise.all(cases.filter((x) => x.inject).map(async (c) => {
    const p = await openPage(ctx)
    const r = await runBoard(p, [c.inject], c.root)
    await p.close()
    const pass = r.code === c.code && (c.has || []).every((t) => r.text.includes(t)) && !(c.hasNot || []).some((t) => r.text.includes(t))
    report(c.name, pass, `want exit ${c.code} with ${JSON.stringify(c.has || [])}, got exit ${r.code}: ${r.text}`)
  }))
  // Vite on a taken port: its own message must come through.
  const taken = createServer((s) => s.destroy())
  await new Promise((r) => taken.listen(0, 'localhost', r))
  const said = await startVite(taken.address().port).then((v) => { stop(v); return 'it started' }, (e) => e.message)
  taken.close()
  report('vite output on a failed start', /already in use/.test(said), said)
  console.log(failed ? `${failed} of ${cases.length + 1} failed` : `${cases.length + 1} cases pass`)
  return failed ? 1 : 0
}
