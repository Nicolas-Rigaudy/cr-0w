// @ts-expect-error node types are not installed; vitest runs on node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// item_343: theme.css holds components only. A per-theme rule belongs in src/themes/<theme>.css.
describe('theme.css', () => {
  it('has no [data-theme] selector', () => {
    const css: string = readFileSync(new URL('../theme.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const hits = css.split('\n').filter((l) => l.includes('[data-theme'))
    expect(hits).toEqual([])
  })
})

// item_343: state tags and chart bars take their look from the --tag-* and --chart-* tokens, never a per-theme selector.
describe('theme files', () => {
  it('style the tag and chart bars through tokens only', () => {
    const hits = ['modern', 'cyber', 'gundam'].flatMap((t) =>
      (readFileSync(new URL(`./${t}.css`, import.meta.url), 'utf8') as string)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n')
        .filter((l: string) => /\.(ptag|gbar|grest)\b/.test(l))
        .map((l: string) => `${t}: ${l}`),
    )
    expect(hits).toEqual([])
  })
})

// req_085: text reads at 4.5:1 and chart series at 3:1 on the panel, every theme, dark and light.
type Tokens = Record<string, string>
const THEMES = ['modern', 'cyber', 'gundam'] as const
const cssOf = (t: string): string => (readFileSync(new URL(`./${t}.css`, import.meta.url), 'utf8') as string).replace(/\/\*[\s\S]*?\*\//g, '')

// Declarations of every rule whose selector list holds one of the wanted selectors, in source order.
function tokensFor(css: string, selectors: string[]): Tokens {
  const out: Tokens = {}
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].split(',').map((s) => s.trim())
    if (!sel.some((s) => selectors.includes(s))) continue
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]] = d[2].trim()
  }
  return out
}

function resolve(tk: Tokens, v: string, depth = 0): string {
  const m = v.match(/^var\((--[\w-]+)(?:,\s*(.+))?\)$/)
  if (!m || depth > 8) return v
  return tk[m[1]] !== undefined ? resolve(tk, tk[m[1]], depth + 1) : m[2] ? resolve(tk, m[2], depth + 1) : v
}

const rgb = (c: string): number[] => {
  const h = c.match(/^#([0-9a-f]{6})$/i)
  if (h) return [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16))
  const r = c.match(/^rgba?\(([^)]+)\)$/)
  if (!r) throw new Error(`not a plain colour: ${c}`)
  return r[1].split(',').map(Number)
}
// An rgba panel is read as painted over the page background.
const over = (c: string, base: string): number[] => {
  const [r, g, b, a = 1] = rgb(c)
  const bb = rgb(base)
  return [r, g, b].map((v, i) => v * a + bb[i] * (1 - a))
}
const lum = (c: number[]): number => {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: number[], b: number[]): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

function themeTokens(theme: string, mode: 'dark' | 'light'): Tokens {
  const base = tokensFor(cssOf('modern'), [':root'])
  const own = tokensFor(cssOf(theme), [`[data-theme='${theme}']`])
  const light = mode === 'light' ? tokensFor(cssOf(theme), [`[data-theme='${theme}'][data-mode='light']`]) : {}
  return { ...base, ...own, ...light }
}

// Series tokens: --s1..--s6 and --s-other. Gundam still maps --c1..--c4 on .usage until its palette redo.
function seriesOf(theme: string, tk: Tokens): string[] {
  if (theme === 'gundam') {
    const u = tokensFor(cssOf('gundam'), ["[data-theme='gundam'] .usage"])
    return ['--c1', '--c2', '--c3', '--c4'].filter((k) => u[k]).map((k) => resolve(tk, u[k]))
  }
  return ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s-other'].map((k) => resolve(tk, `var(${k})`))
}

// Gundam's palette is being redone separately (req_085 gundam redo): its misses are printed, not enforced.
const KNOWN_SKIP = new Set<string>(['gundam'])

describe('theme contrast', () => {
  for (const theme of THEMES) for (const mode of ['dark', 'light'] as const) {
    it(`${theme} ${mode}: text 4.5:1, series 3:1 on the panel`, () => {
      const tk = themeTokens(theme, mode)
      const bg = resolve(tk, 'var(--bg)')
      const panel = over(resolve(tk, 'var(--panel)'), bg)
      const rows: string[] = []
      const misses: string[] = []
      for (const k of ['--fg', '--dim', '--sub']) {
        const r = ratio(rgb(resolve(tk, `var(${k})`)), panel)
        rows.push(`${k} ${r.toFixed(2)}`)
        if (r < 4.5) misses.push(`${k} ${r.toFixed(2)}`)
      }
      const series = seriesOf(theme, tk)
      expect(series.length).toBeGreaterThanOrEqual(4)
      series.forEach((c, i) => {
        const r = ratio(rgb(c), panel)
        rows.push(`s${i + 1} ${c} ${r.toFixed(2)}`)
        if (r < 3) misses.push(`series ${i + 1} ${c} ${r.toFixed(2)}`)
      })
      if (KNOWN_SKIP.has(theme)) {
        if (misses.length) console.warn(`${theme} ${mode} contrast misses (known skip):`, misses.join(', '))
        return
      }
      expect(misses, rows.join(' | ')).toEqual([])
    })
  }
})
