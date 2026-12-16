// Conversation pages of a session or a mission's last run (item_177 chat). The core
// routes GET /api/sessions/{pid}/conversation and /api/missions/{id}/conversation pass
// `cdx conversation` pages through: entries in order, a cursor for what came after,
// a before cursor for older turns.

export interface Entry {
  at: string
  id: string
  role: 'user' | 'assistant' | 'tool'
  text: string
  tool_name?: string | null
  tool_summary?: string | null
}

export interface ConversationPage {
  account: string
  conversation_id: string
  entries: Entry[]
  next_cursor?: string
  before_cursor?: string
  has_more: boolean
  reset_required?: boolean
}

// A run target (item_318) reads an ended dispatch run by its id; a live run reads through its pid.
export type ChatTarget = { pid: number } | { mission: string } | { run: string }

// One key per target: p<pid>, m<mission>, r<run>.
export const chatKey = (t: ChatTarget) => ('pid' in t ? `p${t.pid}` : 'mission' in t ? `m${t.mission}` : `r${t.run}`)
export interface PageAsk { tail?: number; cursor?: string; before?: string }

// What the chat shows: a message, or one fold for a run of tool entries.
export type Block =
  | { kind: 'me' | 'cr'; id: string; at: string; text: string; who: boolean }
  | { kind: 'tools'; id: string; calls: number; tools: string[]; entries: Entry[] }

// Consecutive tool entries fold into one line: calls counted on "Call recorded", tool
// names listed once in first-use order. A message shows its who label unless the
// message just before it (folds aside) came from the same side.
export function blocksOf(entries: Entry[]): Block[] {
  const out: Block[] = []
  let last: 'me' | 'cr' | null = null
  for (const e of entries) {
    if (e.role === 'tool') {
      let f = out[out.length - 1]
      if (f?.kind !== 'tools') out.push((f = { kind: 'tools', id: e.id, calls: 0, tools: [], entries: [] }))
      f.entries.push(e)
      if ((e.tool_summary ?? '').startsWith('Call')) f.calls++
      if (e.tool_name && !f.tools.includes(e.tool_name)) f.tools.push(e.tool_name)
      continue
    }
    if (!e.text.trim()) continue
    const kind = e.role === 'user' ? 'me' : 'cr'
    out.push({ kind, id: e.id, at: e.at, text: e.text, who: last !== kind })
    last = kind
  }
  // A fold of results alone (call on an earlier page) still counts as one call.
  for (const b of out) if (b.kind === 'tools' && b.calls === 0) b.calls = 1
  return out
}

// Assistant text as display parts: paragraphs, list lines, code blocks, headings, tables.
export type Align = 'l' | 'c' | 'r' | ''
export type Part =
  | { t: 'p' | 'h'; text: string }
  | { t: 'li'; mark: string; text: string }
  | { t: 'code'; text: string }
  | { t: 'table'; head: string[]; align: Align[]; rows: string[][] }
  | { t: 'img'; alt: string; path: string }

// An image on its own line (item_356): ![alt](/abs/path.png), or a bare absolute image path,
// in backticks or not. Only absolute paths: core serves local files, never a remote URL.
const IMG_EXT = /\.(png|jpe?g|webp|gif|svg)$/i
export function imageOf(line: string): { alt: string; path: string } | null {
  const l = line.trim()
  const md = /^!\[([^\]]*)\]\(<?(\/[^)<>]+?)>?\)$/.exec(l)
  const bare = /^`?(\/[^`]+?)`?$/.exec(l)
  const path = md?.[2] ?? bare?.[1]
  if (!path || !IMG_EXT.test(path) || path.split('/').includes('..')) return null
  return { alt: md?.[1] ?? '', path }
}

// GFM table cells: outer pipes optional, `\|` stays a literal pipe.
const isRow = (l: string) => /^\s*\|/.test(l) || /[^\\]\|/.test(l)
function cellsOf(l: string): string[] {
  let s = l.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
}
const SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
const alignOf = (c: string): Align => (c.startsWith(':') ? (c.endsWith(':') ? 'c' : 'l') : c.endsWith(':') ? 'r' : '')

export function partsOf(text: string): Part[] {
  const out: Part[] = []
  const lines = text.replace(/\r/g, '').split('\n')
  let para: string[] = []
  const flush = () => { if (para.length) out.push({ t: 'p', text: para.join('\n') }); para = [] }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (/^\s*```/.test(l)) {
      flush()
      const code: string[] = []
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i])
      out.push({ t: 'code', text: code.join('\n') })
      continue
    }
    if (isRow(l) && i + 1 < lines.length && SEP.test(lines[i + 1])) {
      const head = cellsOf(l)
      const align = cellsOf(lines[i + 1]).map(alignOf)
      if (align.length === head.length) {
        flush()
        const rows: string[][] = []
        i++
        while (i + 1 < lines.length && lines[i + 1].trim() && isRow(lines[i + 1])) {
          const r = cellsOf(lines[++i])
          rows.push(head.map((_, k) => r[k] ?? ''))
        }
        out.push({ t: 'table', head, align, rows })
        continue
      }
    }
    const img = imageOf(l)
    if (img) { flush(); out.push({ t: 'img', ...img }); continue }
    const h = /^#{1,6}\s+(.*)$/.exec(l)
    const li = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/.exec(l)
    if (!l.trim()) flush()
    else if (h) { flush(); out.push({ t: 'h', text: h[1] }) }
    else if (li) { flush(); out.push({ t: 'li', mark: /\d/.test(li[2]) ? li[2] : '•', text: li[3] }) }
    else para.push(l)
  }
  flush()
  return out
}

// Inline marks: **bold** and `code`; everything else stays as written.
export type Span = { t: 'txt' | 'b' | 'code'; text: string }
export function spansOf(s: string): Span[] {
  const out: Span[] = []
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g
  let at = 0
  for (let m; (m = re.exec(s)); at = re.lastIndex) {
    if (m.index > at) out.push({ t: 'txt', text: s.slice(at, m.index) })
    out.push(m[1] != null ? { t: 'b', text: m[1] } : { t: 'code', text: m[2] })
  }
  if (at < s.length) out.push({ t: 'txt', text: s.slice(at) })
  return out
}

// A streaming reply cut mid-span: drop the opener left without its closer, so `**` or a
// backtick never shows for a moment before the rest of the span arrives (item_287).
export function partialText(s: string): string {
  const fence = (s.match(/^\s*```/gm) ?? []).length % 2 === 1
  if (fence) return s
  const last = s.lastIndexOf('\n') + 1
  let tail = s.slice(last)
  if ((tail.match(/\*\*/g) ?? []).length % 2) { const i = tail.lastIndexOf('**'); tail = tail.slice(0, i) + tail.slice(i + 2) }
  if ((tail.replace(/\*\*/g, '').match(/`/g) ?? []).length % 2) { const i = tail.lastIndexOf('`'); tail = tail.slice(0, i) + tail.slice(i + 1) }
  return s.slice(0, last) + tail
}

export const conversationPath = (t: ChatTarget) =>
  'pid' in t ? `/sessions/${t.pid}/conversation`
    : 'mission' in t ? `/missions/${encodeURIComponent(t.mission)}/conversation`
      : `/runs/${encodeURIComponent(t.run)}/conversation`

export function pageQuery(p: PageAsk) {
  if (p.cursor) return `?cursor=${encodeURIComponent(p.cursor)}`
  if (p.before) return `?before=${encodeURIComponent(p.before)}`
  return p.tail ? `?tail=${p.tail}` : ''
}
