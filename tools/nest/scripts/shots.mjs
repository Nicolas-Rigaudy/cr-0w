// Headless screenshots of the Nest screens at the three board sizes, both themes.
// Usage: node scripts/shots.mjs <out_dir> [all|work|perso] [--fixtures] [--gl] [--tabs] [--chat] [--only=inbox,desk]
//   scope: sets the saved scope filter (nest.scope) before load.
//   --fixtures: runs vite dev (fixture data, pinned clock) instead of vite preview of dist/.
//   --gl: live WebGL heads on software GL (nest.head=gl), as on a real screen.
//   --tabs: phone sizes only, the More sheet states and checks (see moreSheet below).
//   --only: comma list of SCREENS keys; default all of them.
//   --port=4327: the dev or preview port (SHOTS_PORT works too), when another run holds 4317.
//   --sizes=1440x900,390x844: these viewports instead of the board sizes (named by WxH).
//   --rail=320,480,640: Home only at 1280x900 with the butler rail open at each width (item_256),
//     plus drag, reload, double-click, arrow keys, fold button and 60% cap checks.
// Without --fixtures, run `npm run build` first.
// Never opens a visible window: uses chromium-headless-shell from playwright-core.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
// cdx runs with a sandboxed HOME: the browser lives in the real home cache (as ops-accounts-shots.mjs).
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join('/home', process.env.USER || 'user', '.cache', 'ms-playwright')
const { chromium } = await import('playwright-core')

const USAGE = 'usage: shots.mjs <out_dir> [all|work|perso] [--fixtures] [--gl] [--tabs] [--chat] [--only=inbox,desk] [--rail=320,480] [--themes=gundam:dark,gundam:light] [--wait=ms] [--sizes=1440x900,390x844] [--port=n]'
const args = process.argv.slice(2)
const fixtures = args.includes('--fixtures')
const gl = args.includes('--gl')
const tabs = args.includes('--tabs')
// The owner reviews page designs with the butler chat folded; --chat keeps it open.
const chat = args.includes('--chat')
const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',').filter(Boolean)
// --themes=gundam:dark,gundam:light picks themes and modes (default modern and cyber, mode left to the theme).
const themes = (args.find((a) => a.startsWith('--themes='))?.slice(9).split(',').filter(Boolean) ?? ['modern', 'cyber'])
  .map((t) => { const [name, mode = ''] = t.split(':'); return { name, mode, tag: mode ? `${name}-${mode}` : name } })
const rails = args.find((a) => a.startsWith('--rail='))?.slice(7).split(',').map(Number)
// --wait=6000 holds each screen that long before the shot, so an entry reveal (Desk) has finished.
const wait = Number(args.find((a) => a.startsWith('--wait='))?.slice(7)) || 0
const sizes = args.find((a) => a.startsWith('--sizes='))?.slice(8).split(',').filter(Boolean).map((t) => t.split('x').map(Number))
const [out, scope = ''] = args.filter((a) => a !== '--fixtures' && a !== '--tabs' && a !== '--chat' && a !== '--gl' && !a.startsWith('--only=') && !a.startsWith('--themes=') && !a.startsWith('--rail=') && !a.startsWith('--wait=') && !a.startsWith('--sizes=') && !a.startsWith('--port='))
if (!out || out.startsWith('-') || !['', 'all', 'work', 'perso'].includes(scope) || rails?.some((w) => !(w > 0)) || sizes?.some(([w, h]) => !(w > 0 && h > 0))) {
  console.error(USAGE)
  process.exit(2)
}
mkdirSync(out, { recursive: true })

const PORT = Number(args.find((a) => a.startsWith('--port='))?.slice(7)) || Number(process.env.SHOTS_PORT) || 4317 // another worktree may be shooting on 4317
const SIZES = sizes ? Object.fromEntries(sizes.map(([w, h]) => [`${w}x${h}`, [w, h]])) : tabs ? { cover: [368, 812], inner: [707, 691] } : { cover: [368, 812], inner: [707, 691], laptop: [1440, 900] }
const SCREENS = {
  home: '/',
  projects: '/projects', // health groups, road, gantt and start list (item_329)
  'projects-detail': '/projects?p=cr-0w', // the phone project detail (item_329)
  'project-group': '/projects?p=circle', // a group on the board: members and merged needs (item_222)
  'project-lambda': '/projects?p=lambda', // MRs waiting on the owner in the Now block (item_222)
  missions: '/missions',
  detail: '/missions/20261109-build-inbox-filters',
  inbox: '/inbox',
  review: '/inbox?item=20261109-fix-push-token-refresh/v1', // design review on the flip stage (item_211)
  plan: '/inbox?item=20261109-build-inbox-filters/v1', // every plan question answered in place (item_423)
  desk: '/desk',
  'desk-mission': '/desk?unit=mission%3A20261109-build-inbox-filters', // a mission detail laid out like a session (item_447)
  'desk-land': '/desk?unit=run%3Ab0a7c0d1', // a finished personal run: one landing ask (item_499)
  'desk-land-sheet': '/desk?unit=run%3Ab0a7c0d1', // the Land on main confirm sheet (item_499)
  'desk-land-stopped': '/desk?unit=run%3Ab0a7c0d2', // a stopped landing: step, reason, retry (item_499)
  'desk-failed': '/desk?failed=1', // the Desk badge: failed rows only (item_292)
  'desk-mission-link': '/ops?mission=20261109-build-inbox-filters', // an old mission link lands on Desk (item_292)
  mrs: '/mrs',
  agenda: '/agenda',
  'mrs-review': '/mrs?mr=242', // an MR to review in the detail (item_225)
  'mrs-patterns': '/mrs?mr=239&tab=patterns', // the review patterns tab (item_225)
  'mrs-detail': '/mrs?mr=239', // the phone MR page (item_304)
  'mrs-rv': '/mrs?mr=242&tab=review', // the Review tab on the findings step (item_301)
  'mrs-rv-send': '/mrs?mr=242&tab=review&step=send', // the batch to send (item_301)
  'mrs-rv-sum': '/mrs?mr=242&tab=review&step=summary', // the summary step (item_301)
  'agenda-detail': '/agenda?meet=next', // the phone meeting page (item_304)
  reports: '/reports', // ritual tiles, settled outputs and the reader (item_258)
  'reports-retro': '/reports?kind=retro', // filtered by a ritual, phone opens the list (item_258)
  'reports-detail': '/reports?id=afk%3A2026-11-09', // the phone report page (item_304)
  settings: '/settings', // Look pane on laptop, the pane list on phone (item_284)
  'settings-look': '/settings?pane=look',
  'settings-pages': '/settings?pane=pages',
  ops: '/ops', // timeline, totals, lane detail and queue (item_304 gundam)
  'ops-lane': '/ops?run=w-shop', // a stuck run opened: phone lane page (item_304)
  usage: '/usage/acct1', // account page, PER DAY in $ (item_227)
  'usage-limits': '/usage/acct1?unit=lim', // PER DAY in % of the weekly limit (item_227)
  'usage-session': '/usage/acct1?tab=session', // PER SESSION table (item_227)
  'usage-analysis': '/usage/acct1?view=analysis', // gundam phone Analysis page, per day (item_304)
}
// Screens shot after a click (a sheet opened from a button).
const CLICK = {
  'desk-land-sheet': 'button:has-text("Land on main")',
}
// Phone shots that open scrolled to a pane (board usage phone "analysis" frame).
const PHONE_SCROLL = {
  'usage-limits': 'section.deck[aria-label="Analysis"], section[aria-label="Analysis"]',
  'usage-session': 'section.deck[aria-label="Analysis"], section[aria-label="Analysis"]',
}
const unknown = (only ?? []).filter((n) => !(n in SCREENS))
if (unknown.length || (only && !only.length)) {
  console.error(`${USAGE}\nscreens: ${Object.keys(SCREENS).join(', ')}`)
  process.exit(2)
}
const shoot = Object.entries(SCREENS).filter(([n]) => !only || only.includes(n))

// A server already on the port would be shot instead of this checkout (another worktree's run).
if (await fetch(`http://localhost:${PORT}`).then(() => true, () => false)) {
  console.error(`port ${PORT} is busy (another shots run?). Set SHOTS_PORT to a free port.`)
  process.exit(2)
}
const cmd = fixtures ? ['vite', '--port', String(PORT), '--strictPort'] : ['vite', 'preview', '--port', String(PORT), '--strictPort']
// Own process group, so the kill below also stops vite under npx.
const server = spawn('npx', cmd, { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
const base = `http://localhost:${PORT}`
for (let i = 0; i < 100; i++) {
  try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) }
}

// --tabs: phone tab bar B (item_206). Missions, then Reports picked through More, each with
// the sheet closed and open. Checks pick, outside tap, Escape and focus; exits 1 on a failure.
const failed = []
async function moreSheet(page, tag, w) {
  const check = (name, pass) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${tag} ${name}`); if (!pass) failed.push(`${tag} ${name}`) }
  const shot = async (n) => {
    await page.mouse.move(1, 1)
    await page.waitForTimeout(fixtures ? 600 : 100)
    const file = `${out}/${n}-${tag}.png`
    await page.screenshot({ path: file })
    console.log(file)
  }
  const more = page.locator('.tabbar button.tab')
  const sheet = page.locator('.more-sheet')
  const focused = () => page.evaluate(() => document.activeElement?.textContent)
  await page.goto(base + '/missions', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await shot('missions')
  check('five tabs', (await page.locator('.tabbar > .tab').count()) === 5)
  check('Missions highlighted', (await page.locator('.tabbar [aria-current="page"]').innerText()).trim() === 'Missions')
  check('labels 11px', (await more.evaluate((e) => getComputedStyle(e).fontSize)) === '11px')
  await more.click()
  check('More expanded', (await more.getAttribute('aria-expanded')) === 'true')
  check('focus on first item', (await focused()) === 'MRs')
  await page.evaluate(() => document.activeElement?.blur())
  await shot('missions-more')
  await page.mouse.click(w / 2, 200)
  check('outside tap closes', (await sheet.count()) === 0)
  await more.click()
  await page.keyboard.press('Escape')
  check('Escape closes', (await sheet.count()) === 0)
  check('Escape refocuses More', await more.evaluate((e) => e === document.activeElement))
  await more.click()
  await page.getByRole('link', { name: 'Reports' }).click()
  check('pick closes', (await sheet.count()) === 0)
  check('pick opens Reports', new URL(page.url()).pathname === '/reports')
  check('More highlighted on Reports', (await more.getAttribute('aria-current')) === 'page')
  check('More name', (await more.evaluate((e) => e.textContent)) === 'More, Reports open')
  await page.evaluate(() => document.activeElement?.blur())
  await shot('reports')
  await more.click()
  check('focus on the open screen', (await focused()) === 'Reports')
  await page.evaluate(() => document.activeElement?.blur())
  for (const [name, ratio] of await contrast(page, ['.tabbar > .tab:not([aria-current])', '.tabbar > [aria-current="page"]', '.more-item:not([aria-current])', '.more-item[aria-current="page"]'])) {
    check(`contrast ${name} ${ratio.toFixed(1)}:1`, ratio >= 4.5)
  }
  await shot('reports-more')
}

// WCAG contrast of each selector's text against its blended background.
function contrast(page, selectors) {
  return page.evaluate((sels) => {
    const rgba = (s) => { const v = s.match(/[\d.]+/g).map(Number); return [v[0], v[1], v[2], v[3] ?? 1] }
    const over = (top, bot) => [0, 1, 2].map((i) => top[i] * top[3] + bot[i] * (1 - top[3])).concat(1)
    const bg = (el) => {
      const stack = []
      for (let e = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor)
        if (c[3] > 0) stack.push(c)
        if (c[3] === 1) break
      }
      return stack.reverse().reduce((acc, c) => over(c, acc), [0, 0, 0, 1])
    }
    const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    return sels.flatMap((s) => [...document.querySelectorAll(s)].slice(0, 1).map((el) => {
      const b = bg(el)
      const f = over(rgba(getComputedStyle(el).color), b)
      const [hi, lo] = [lum(f), lum(b)].sort((x, y) => y - x)
      return [s, (hi + 0.05) / (lo + 0.05)]
    }))
  }, selectors)
}

// --rail (item_256): Home at 1280x900, rail open at each width, then the grip checks.
async function railShots(browser, theme) {
  const [w, h] = [1280, 900]
  const width = (page) => page.evaluate(() => Math.round(document.querySelector('.b-rail')?.getBoundingClientRect().width ?? 0))
  const check = (tag, n, pass) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${tag} ${n}`); if (!pass) failed.push(`${tag} ${n}`) }
  const open = async (page) => {
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    if (fixtures) await page.waitForSelector('.hero-pl[data-c]', { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(fixtures ? 600 : 100)
  }
  const ctxFor = async (rw) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, timezoneId: 'Europe/Paris' })
    await ctx.addInitScript(([t, s, r]) => {
      localStorage.setItem('nest.theme', t)
      localStorage.setItem('nest.rail', 'open')
      if (s) localStorage.setItem('nest.scope', s)
      if (r && !sessionStorage.getItem('shots.seeded')) { localStorage.setItem('nest.railw', String(r)); sessionStorage.setItem('shots.seeded', '1') }
    }, [theme, scope, rw])
    return ctx
  }
  for (const rw of rails) {
    const tag = `home-1280-rail${rw}-${theme}`
    const ctx = await ctxFor(rw)
    const page = await ctx.newPage()
    await open(page)
    await page.mouse.move(1, 1)
    // The hero line repaints late after a wide rail reflows the hero.
    await page.waitForTimeout(2500)
    const file = `${out}/${tag}.png`
    await page.screenshot({ path: file })
    console.log(file)
    check(tag, `rail ${rw}px`, (await width(page)) === Math.min(rw, Math.floor(w * 0.6)))
    check(tag, 'no sideways scroll', (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0)
    const hero = await page.evaluate(() => Math.round(document.querySelector('.hero-slot')?.getBoundingClientRect().width ?? 0))
    check(tag, `hero visible (${hero}px)`, hero >= 160)
    // Hero line inside the hero, nothing wider than its column.
    const fit = await page.evaluate(() => {
      const say = document.querySelector('.hero-say')?.getBoundingClientRect(), slot = document.querySelector('.hero-slot')?.getBoundingClientRect()
      const wide = [...document.querySelectorAll('.home-lp .rail .line > *')].filter((e) => e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1).length
      return { say: !!say && !!slot && say.left >= slot.left && say.right <= slot.right, wide }
    })
    check(tag, 'hero line inside the hero', fit.say)
    check(tag, `left column rows fit (${fit.wide} over)`, fit.wide === 0)
    await ctx.close()
  }
  // Grip: drag to 600, reload keeps it, cap at 60%, double-click, arrows.
  const tag = `grip-${theme}`
  const ctx = await ctxFor(0)
  const page = await ctx.newPage()
  await open(page)
  const box = await page.locator('.rl-grip').boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 140, y, { steps: 5 })
  await page.mouse.move(x - 280, y, { steps: 5 })
  await page.mouse.up()
  check(tag, 'drag to 600px', (await width(page)) === 600)
  await open(page)
  check(tag, 'reload keeps 600px', (await width(page)) === 600)
  const b2 = await page.locator('.rl-grip').boundingBox()
  await page.mouse.move(b2.x + 4, y)
  await page.mouse.down()
  await page.mouse.move(10, y, { steps: 5 })
  await page.mouse.up()
  check(tag, `cap at 60% (${await width(page)}px)`, (await width(page)) === Math.floor(w * 0.6))
  await page.locator('.rl-grip').dblclick()
  check(tag, 'double-click resets to 320px', (await width(page)) === 320)
  await page.locator('.rl-grip').focus()
  await page.keyboard.press('ArrowLeft')
  check(tag, 'Left widens by 24px', (await width(page)) === 344)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  check(tag, 'Right narrows by 24px', (await width(page)) === 296)
  await page.click('.rl-kbd')
  await page.waitForTimeout(100)
  check(tag, 'folded rail stays 56px', (await width(page)) === 56)
  await ctx.close()
}

const browser = await chromium.launch({ headless: true, args: gl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] })
try {
  for (const { name: themeName, mode, tag: theme } of themes) {
    if (rails) { await railShots(browser, themeName); continue }
    for (const [size, [w, h]] of Object.entries(SIZES)) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, timezoneId: 'Europe/Paris' })
      await ctx.addInitScript(([t, s, g, c, m]) => {
        localStorage.setItem('nest.theme', t)
        if (m) localStorage.setItem('nest.mode', m)
        if (!c) { localStorage.setItem('nest.rail', 'folded'); localStorage.setItem('nest.rail.home', 'folded') }
        if (g) localStorage.setItem('nest.head', 'gl')
        if (s) localStorage.setItem('nest.scope', s)
      }, [themeName, scope, gl, chat, mode])
      const page = await ctx.newPage()
      if (tabs) {
        await moreSheet(page, `${size}-${theme}`, w)
        await ctx.close()
        continue
      }
      for (const [name, path] of shoot) {
        await page.goto(base + path, { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts.ready)
        if (fixtures && name === 'home') await page.waitForSelector('.hero-pl[data-c]', { timeout: 15000 }).catch(() => {})
        await page.waitForTimeout(Math.max(wait, fixtures ? 600 : 0))
        if (CLICK[name]) {
          const ok = await page.locator(CLICK[name]).first().click({ timeout: 5000 }).then(() => true, () => false)
          if (!ok) { console.log(`FAIL ${name}-${size}-${theme} no ${CLICK[name]}`); failed.push(`${name}-${size}-${theme} click`) }
          await page.waitForTimeout(1200)
        }
        if (size !== 'laptop' && PHONE_SCROLL[name]) {
          const ok = await page.evaluate((s) => { const el = document.querySelector(s); el?.scrollIntoView({ block: 'start' }); return !!el }, PHONE_SCROLL[name])
          if (!ok) { console.log(`FAIL ${name}-${size}-${theme} no ${PHONE_SCROLL[name]}`); failed.push(`${name}-${size}-${theme} scroll`) }
          await page.waitForTimeout(100)
        }
        const file = `${out}/${name}-${size}-${theme}.png`
        await page.screenshot({ path: file })
        console.log(file)
        // No sideways scroll: the header and the screen fit the board width.
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        if (over > 0) { console.log(`FAIL ${name}-${size}-${theme} ${over}px wider than the screen`); failed.push(`${name}-${size}-${theme} width`) }
        // Butler chat log opens on its last message (rail on laptop, sheet on phone).
        const gap = await page.evaluate(() => {
          const el = [...document.querySelectorAll('.rl-log')].find((e) => e.clientHeight > 0)
          return el && el.scrollHeight > el.clientHeight ? el.scrollHeight - el.clientHeight - el.scrollTop : null
        })
        if (gap !== null) {
          const pass = gap <= 2
          console.log(`${pass ? 'PASS' : 'FAIL'} ${name}-${size}-${theme} chat log at the bottom (gap ${Math.round(gap)}px)`)
          if (!pass) failed.push(`${name}-${size}-${theme} chat log`)
        }
        // Phone and Fold: tap the mission row and shoot its open detail (item_447).
        if (name === 'desk-mission' && size !== 'laptop') {
          await page.getByText('Pick a filter for the work list').first().click()
          await page.waitForTimeout(fixtures ? 600 : 100)
          const file = `${out}/${name}-${size}-${theme}-open.png`
          await page.screenshot({ path: file })
          console.log(file)
        }
        // Phone and Fold: the header badge opens the chat sheet (item_176). Shot, checks, Escape.
        if (name === 'home' && size !== 'laptop' && (await page.locator('.b-badge').count())) {
          const tag = `chat-${size}-${theme}`
          const check = (n, pass) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${tag} ${n}`); if (!pass) failed.push(`${tag} ${n}`) }
          await page.locator('.b-badge').click()
          await page.waitForTimeout(fixtures ? 600 : 100)
          check('sheet opens', (await page.locator('.b-sheet').count()) === 1)
          const g = await page.evaluate(() => { const el = document.querySelector('.b-sheet .rl-log'); return el ? el.scrollHeight - el.clientHeight - el.scrollTop : 0 })
          check(`log at the bottom (gap ${Math.round(g)}px)`, g <= 2)
          for (const [s, ratio] of await contrast(page, ['.b-sheet .rl-mood', '.b-sheet .rl-line', '.b-sheet .rl-msg.cr p', '.b-sheet .rl-msg.you p', '.b-sheet .rl-who', '.b-sheet .rl-chip'])) {
            check(`contrast ${s} ${ratio.toFixed(1)}:1`, ratio >= 4.5)
          }
          const file = `${out}/${tag}.png`
          await page.screenshot({ path: file })
          console.log(file)
          await page.keyboard.press('Escape')
          check('Escape closes', (await page.locator('.b-sheet').count()) === 0)
        }
      }
      await ctx.close()
    }
  }
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch { server.kill() }
}
if (failed.length) { console.error(`${failed.length} check(s) failed`); process.exit(1) }
