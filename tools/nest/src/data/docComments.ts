// Comments on a doc in an ask (item_351): a paragraph of a Markdown file or a page of a PDF,
// sent with the answer as numbered lines that quote what they are about.
import type { InboxItem, InboxVerb } from './types'

export interface DocComment {
  id: number
  doc: string // file name
  block?: number // Markdown block index (blocksOf)
  page?: number // PDF page
  quote: string // short plain text of the paragraph, empty for a page
  text: string
  at: string // HH:MM
}

const FENCE = /^(```|~~~)/

// The commentable blocks of a Markdown text: split on blank lines, a fenced block kept whole,
// a heading on its own.
export function blocksOf(md: string): string[] {
  const out: string[] = []
  let cur: string[] = []
  let fence = ''
  const flush = () => { if (cur.some((l) => l.trim())) out.push(cur.join('\n').trim()); cur = [] }
  for (const line of md.split('\n')) {
    const f = line.trim().match(FENCE)?.[1]
    if (fence) { cur.push(line); if (f === fence) { fence = ''; flush() } continue }
    if (f) { flush(); fence = f; cur.push(line); continue }
    if (!line.trim()) { flush(); continue }
    if (/^#{1,6}\s/.test(line)) { flush(); out.push(line.trim()); continue }
    cur.push(line)
  }
  flush()
  return out
}

export const isHeading = (b: string) => /^#{1,6}\s/.test(b)

// A short plain quote of a block: Markdown marks dropped, cut at n characters.
export function quoteOf(block: string, n = 70): string {
  const plain = block
    .replace(/^(```|~~~).*$/gm, '')
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\|?[\s:|-]+\|[\s:|-]*$/gm, '')
    .replace(/\|/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.length > n ? `${plain.slice(0, n).trimEnd()}…` : plain
}

// Where a comment points, for the answer and the card.
export function placeOf(c: DocComment, manyDocs: boolean): string {
  if (c.page !== undefined) return `${c.doc} page ${c.page}`
  return `${manyDocs ? `${c.doc} ` : ''}"${c.quote}"`
}

// Comments in reading order: per doc, then paragraph or page.
export function ordered(cs: DocComment[], docs: string[]): DocComment[] {
  const d = (c: DocComment) => { const n = docs.indexOf(c.doc); return n < 0 ? docs.length : n }
  return [...cs].sort((a, b) => d(a) - d(b) || (a.page ?? a.block ?? 0) - (b.page ?? b.block ?? 0) || a.id - b.id)
}

// The answer text: a head line, the numbered comments with their quote, then the general note.
export function composeAnswer(head: string, cs: DocComment[], docs: string[], note: string): string {
  const many = new Set(cs.map((c) => c.doc)).size > 1
  const lines = [head, ...ordered(cs, docs).map((c, n) => `${n + 1}. ${placeOf(c, many)}: ${c.text.trim()}`)]
  if (note.trim()) lines.push(`Note: ${note.trim()}`)
  return lines.join('\n')
}

export type DocAction = 'approve' | 'change' | 'reject'
// The verb each doc action sends: a crow ask answers with words, a mission row with its own
// gate verbs (report ok/msg/abandon, mockup approve/change/abandon).
export function docVerbs(r: InboxItem): Partial<Record<DocAction, InboxVerb>> {
  const has = (...vs: InboxVerb[]) => vs.find((v) => r.verbs.includes(v))
  if (r.source === 'ask') return { approve: 'answer', change: 'answer', reject: 'answer' }
  return { approve: has('approve', 'ok', 'go'), change: has('change', 'msg', 'dig'), reject: has('abandon', 'no') }
}

export const HEAD: Record<DocAction, string> = { approve: 'Approved.', change: 'Changes requested.', reject: 'Rejected.' }
