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
