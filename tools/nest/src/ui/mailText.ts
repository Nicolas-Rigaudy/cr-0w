// Plain-text mail bodies from Graph, shaped for reading (item_224): the new text first, then the
// quoted history Outlook appends (a rule line, then From/Sent/To/Subject headers) as folded parts.

export type MailBlock = { kind: 'p'; text: string } | { kind: 'li'; text: string } | { kind: 'q'; text: string }
export type MailPart = { from: string; at: string; blocks: MailBlock[] }
export type MailText = { blocks: MailBlock[]; history: MailPart[] }

const RULE = /^\s*(_{10,}|-{3,}\s*(Original Message|Message d'origine|Ursprüngliche Nachricht)\s*-{3,})\s*$/i
const HEAD = /^\s*(From|Von|De|Sent|Gesendet|Envoyé|Date|To|An|À|A|Cc|Betreff|Subject|Objet)\s*:\s*(.*)$/i
const FROM = /^(from|von|de)$/i
const SENT = /^(sent|gesendet|envoyé|date)$/i
const BULLET = /^\s*[*•·-]\s*$/
const QUOTE = /^\s*>/

function blocks(lines: string[]): MailBlock[] {
  const out: MailBlock[] = []
  for (let n = 0; n < lines.length; n++) {
    const l = lines[n].replace(/\s+$/, '')
    if (!l.trim()) continue
    if (BULLET.test(l)) {
      // Outlook writes a list item as a lone "*" line, then its text on the next line.
      const next = lines[n + 1]?.trim()
      if (next) { out.push({ kind: 'li', text: next }); n++ }
      continue
    }
    const b = /^\s*[*•·-]\s+(.+)$/.exec(l)
    if (b) { out.push({ kind: 'li', text: b[1] }); continue }
    if (QUOTE.test(l)) {
      const last = out[out.length - 1]
      const t = l.replace(/^\s*>\s?/, '')
      if (last?.kind === 'q') last.text += '\n' + t
      else out.push({ kind: 'q', text: t })
      continue
    }
    out.push({ kind: 'p', text: l.trim() })
  }
  return out
}

// Index of a history rule: a rule line followed (blank lines allowed) by a header line.
function isRule(lines: string[], n: number): boolean {
  if (!RULE.test(lines[n])) return false
  for (let k = n + 1; k < Math.min(lines.length, n + 4); k++) {
    if (!lines[k].trim()) continue
    return HEAD.test(lines[k])
  }
  return false
}

export function parseMail(body: string): MailText {
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  const cuts: number[] = []
  lines.forEach((_, n) => { if (isRule(lines, n)) cuts.push(n) })
  if (!cuts.length) return { blocks: blocks(lines), history: [] }
  const history: MailPart[] = []
  cuts.forEach((c, k) => {
    const part = lines.slice(c + 1, cuts[k + 1] ?? lines.length)
    let from = '', at = '', n = 0
    for (; n < part.length; n++) {
      const l = part[n]
      if (!l.trim()) { if (from || at) { n++; break } continue }
      const h = HEAD.exec(l)
      if (!h) break
      if (FROM.test(h[1])) from = h[2].replace(/\s*<[^>]*>\s*$/, '').trim()
      else if (SENT.test(h[1])) at = h[2].trim()
    }
    history.push({ from, at, blocks: blocks(part.slice(n)) })
  })
  return { blocks: blocks(lines.slice(0, cuts[0])), history }
}

export function initials(name: string): string {
  const w = name.replace(/<[^>]*>|[^\p{L}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean)
  return ((w[0]?.[0] ?? '?') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase()
}

// Split text into plain runs and links (http/https), for rendering.
export function linkParts(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = []
  let at = 0
  for (const m of text.matchAll(/https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/g)) {
    if (m.index! > at) out.push({ text: text.slice(at, m.index) })
    out.push({ text: m[0], href: m[0] })
    at = m.index! + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}
