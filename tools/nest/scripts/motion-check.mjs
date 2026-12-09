// Motion check (req_036): reads the -timeline.json that page-reel.mjs writes and flags what the owner
// rejected before, so a clip is checked before anyone looks at it.
//   - redraw: a construction line drawn near (<= 24 px) a line already drawn on the same axis. On screen it
//     reads as the same line drawn, faded and drawn again.
//   - late line (warning): a box plotted before a line on its edge starts; the line may be another box's.
// Prints the line timeline (axis, position, start ms) and exits 1 when a rule fails.
// Usage: node scripts/motion-check.mjs <timeline.json> [...more]
import { readFileSync } from 'node:fs'
const NEAR = 24
let bad = 0
for (const file of process.argv.slice(2)) {
  const tl = JSON.parse(readFileSync(file, 'utf8'))
  const lines = tl.filter((a) => a.line).sort((a, b) => a.delay - b.delay)
  const plots = tl.filter((a) => !a.line && a.keyframes.some((k) => String(k.maskSize ?? '').includes('2px')))
  console.log(`\n${file}: ${lines.length} lines, ${plots.length} plotted boxes`)
  const seen = { h: [], v: [] }
  for (const l of lines) {
    const prev = seen[l.line].find((p) => Math.abs(p.at - l.at) <= NEAR)
    const flag = prev ? `  REDRAW of ${l.line}@${prev.at} (${prev.delay} ms)` : ''
    if (prev) bad++
    console.log(`  ${l.line} @${String(l.at).padStart(4)}  start ${String(l.delay).padStart(5)} ms${flag}`)
    seen[l.line].push(l)
  }
  for (const p of plots) {
    if (!p.rect) continue
    const own = lines.filter((l) => (l.line === 'h' && Math.abs(l.at - p.rect.y) <= 6) || (l.line === 'v' && Math.abs(l.at - p.rect.x) <= 6))
    if (own.length && Math.min(...own.map((l) => l.delay)) > p.delay) { console.log(`  warn, late line (may belong to another box): ${p.target} plotted at ${p.delay} ms before its lines`) }
  }
}
if (bad) { console.log(`\n${bad} problem(s)`); process.exit(1) }
console.log('\nok')
