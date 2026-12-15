// Poll render counter (item_249 AC3): the app on the api source, every /api read answered with
// the same core contract fixture on every poll, a React commit hook listing the components that
// rendered. A poll that returns unchanged data must not re-render the screen.
// Usage: node scripts/poll-render-check.mjs [screens=/desk,/inbox,/] [secs=12] [etag]
//   etag: answer 304 to If-None-Match (the live core) instead of a 200 with the same body.
// Exit 1 when a screen component re-rendered during the polls.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const SCREENS = (process.argv[2] || '/desk,/inbox,/').split(',')
const SECS = Number(process.argv[3]) || 12
const ETAG = process.argv[4] === 'etag'
const PORT = Number(process.env.PERF_PORT) || 4395
const API = new URL('../../../logics/specs/core_contract/fixtures/api/', import.meta.url).pathname
// Components that stand for a whole screen or the app shell.
const SCREEN = new Set(['App', 'Shell', 'Routes', 'Desk', 'Inbox', 'Home', 'HomeLaptop', 'ButlerRail', 'Brief'])

const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, VITE_NEST_SOURCE: 'api' } })
const base = `http://localhost:${PORT}`
for (let i = 0; i < 80; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
const browser = await chromium.launch({ headless: true })

// Fixture file for an /api path: /state/inbox?all=1 -> state-inbox-all.json, /modules -> modules.json.
function fixture(url) {
  const u = new URL(url)
  let p = u.pathname.replace(/^\/api\//, '').replace(/\//g, '-')
  if (u.searchParams.get('all') === '1') p += '-all'
  const f = `${API}${p}.json`
  return existsSync(f) ? readFileSync(f, 'utf8') : null
}

// Runs before the app: a minimal devtools hook that lists the components each commit rendered.
const hook = () => {
  const w = window
  w.__commits = []
  const name = (f) => {
    const t = f.type
    if (typeof t === 'function') return t.displayName || t.name || 'anon'
    if (t && typeof t === 'object') { const i = t.render || t.type; return t.displayName || (i && (i.displayName || i.name)) || 'anon' }
    return null
  }
  const walk = (f, out) => {
    const alt = f.alternate, n = name(f)
    if (n && (!alt || (f.flags & 1))) out.add(alt ? n : `+${n}`)
    if (!alt && n) return // a new subtree: its top is enough
    if (alt && f.child === alt.child) return // untouched subtree
    for (let c = f.child; c; c = c.sibling) walk(c, out)
  }
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), checkDCE() {}, inject() { return 1 },
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot(_id, root) {
      const out = new Set()
      for (let c = root.current.child; c; c = c.sibling) walk(c, out)
      w.__commits.push({ t: Math.round(performance.now()), names: [...out] })
    },
  }
}

let failed = false
try {
  for (const path of SCREENS) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Europe/Paris' })
    const page = await ctx.newPage()
    await page.addInitScript(hook)
    let reads = 0
    const missing = new Set()
    await ctx.route('**/api/**', (route) => {
      const req = route.request()
      if (req.method() !== 'GET') return route.fulfill({ status: 405, body: '{}' })
      const body = fixture(req.url())
      if (body === null) { missing.add(new URL(req.url()).pathname); return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"no fixture"}' }) }
      reads++
      const tag = `"${body.length}"`
      if (ETAG && req.headers()['if-none-match'] === tag) return route.fulfill({ status: 304, headers: { ETag: tag } })
      return route.fulfill({ status: 200, contentType: 'application/json', headers: ETAG ? { ETag: tag } : {}, body })
    })
    await page.goto(base + path, { waitUntil: 'networkidle' })
    await page.waitForTimeout(5000)
    // Keep the window inside one clock minute: the feed re-renders on a new minute by design.
    while (new Date().getSeconds() > 60 - SECS - 4) await page.waitForTimeout(1000)
    await page.evaluate(() => { window.__commits = [] })
    const r0 = reads
    await page.waitForTimeout(SECS * 1000)
    const commits = await page.evaluate(() => window.__commits)
    await ctx.close()
    const counts = {}
    for (const c of commits) for (const n of c.names) counts[n] = (counts[n] || 0) + 1
    const screen = Object.keys(counts).filter((n) => SCREEN.has(n.replace(/^\+/, '')))
    if (screen.length) failed = true
    if (process.env.TRACE) for (const c of commits) if (c.names.some((n) => SCREEN.has(n))) console.log(c.t, c.names.slice(0, 12).join(" "))
    console.log(JSON.stringify({ screen: path, mode: ETAG ? '304' : '200 same body', apiReads: reads - r0, commits: commits.length, screenRenders: screen, rendered: counts, noFixture: [...missing] }))
  }
} finally { await browser.close(); server.kill() }
process.exit(failed ? 1 : 0)
