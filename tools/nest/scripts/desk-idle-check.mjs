// Headless check of the Desk Idle pane (item_373) on the fixture dev server: an idle session
// sits in Idle, never in Done, on laptop and phone, in every theme and mode.
// Usage: SHOTS_PORT=4392 node scripts/desk-idle-check.mjs [out_dir]
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.SHOTS_PORT) || 4392
const OUT = process.argv[2] || '/tmp/nest-desk-idle'
const base = `http://localhost:${PORT}`
if (await fetch(base).then(() => true, () => false)) { console.error(`port ${PORT} is busy`); process.exit(2) }
mkdirSync(OUT, { recursive: true })
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', cwd: new URL('..', import.meta.url).pathname, detached: true })
for (let i = 0; i < 100; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const IDLE = 'dns check'
const failed = []
const check = (name, pass, got) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got ? ` (${got})` : ''}`); if (!pass) failed.push(name) }
const text = (l) => l.innerText().then((t) => t.replace(/\s+/g, ' ').trim(), () => '')
const browser = await chromium.launch()
try {
  for (const theme of ['cyber', 'gundam', 'modern']) {
    for (const mode of ['dark', 'light']) {
      const tag = `${theme}-${mode}`
      // Laptop: five panes, the idle session in Idle and not in Done.
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      await page.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); localStorage.setItem('nest.mode', m) }, [theme, mode])
      await page.goto(base + '/desk', { waitUntil: 'networkidle' })
      await page.waitForTimeout(600)
      const idle = await text(page.locator('.dk .p-idle'))
      const done = await text(page.locator('.dk .p-done'))
      check(`${tag} laptop: Idle pane lists the idle session`, /^idle\b/i.test(idle) && idle.includes(IDLE), idle.slice(0, 80))
      check(`${tag} laptop: Done does not`, !!done && !done.includes(IDLE))
      check(`${tag} laptop: summary counts idle`, (await text(page.locator('.dk .sum').first())).includes('1 idle'))
      await page.locator('.dk .mpanes').screenshot({ path: `${OUT}/${tag}-laptop.png` })
      await page.close()

      // Phone: five tabs, the Idle tab shows the session.
      const ph = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
      await ph.addInitScript(([t, m]) => { localStorage.setItem('nest.theme', t); localStorage.setItem('nest.mode', m) }, [theme, mode])
      await ph.goto(base + '/desk', { waitUntil: 'networkidle' })
      await ph.waitForTimeout(600)
      const tabs = ph.locator('.dk.m-ph .ptabs [role="tab"]')
      check(`${tag} phone: five pane tabs`, (await tabs.count()) === 5, String(await tabs.count()))
      await tabs.filter({ hasText: 'Idle' }).click()
      await ph.waitForTimeout(300)
      check(`${tag} phone: Idle tab lists the idle session`, (await text(ph.locator('.dk.m-ph'))).includes(IDLE))
      const fits = await ph.evaluate(() => [...document.querySelectorAll('.dk.m-ph .ptabs [role="tab"]')].every((b) => b.scrollWidth <= b.clientWidth + 1))
      check(`${tag} phone: tab labels fit`, fits)
      await ph.screenshot({ path: `${OUT}/${tag}-phone.png` })
      await ph.close()
    }
  }
} finally {
  await browser.close()
  process.kill(-server.pid)
}
console.log(failed.length ? `${failed.length} failed` : 'all passed')
process.exit(failed.length ? 1 : 0)
