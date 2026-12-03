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
