// In-page checks for Nest design boards. board-check.mjs injects this file; it also works by hand.
// window.AUDIT(rootSel, opts): layout faults. window.THEME_AUDIT(rootSel, opts): theme faults.
;window.AUDIT = (rootSel = 'body', o = {}) => {
  // Layout audit for design boards: overlapping in-flow siblings, content leaking out of its box,
  // clipped text without an ellipsis, notes covering content, anything past the viewport edge.
  const notes = o.notes || '.q9note'
  const out = []
  const vis = (e) => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const name = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}"${(e.textContent || '').trim().slice(0, 24)}"`
  const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  const inflow = (e) => !['absolute', 'fixed'].includes(getComputedStyle(e).position)
  const roots = [...document.querySelectorAll(rootSel)]
  const all = roots.flatMap((r) => [r, ...r.querySelectorAll('*')]).filter((e) => !e.closest(notes) && vis(e) && !e.closest('svg') && e.tagName !== 'svg' || e.tagName === 'svg' && vis(e))
  const W = innerWidth, H = innerHeight
  for (const e of all) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e)
    // 1. in-flow siblings overlapping
    const kids = [...e.children].filter((k) => vis(k) && inflow(k) && !k.matches(notes) && !k.matches(o.skip || '.drag'))
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = area(kids[i].getBoundingClientRect(), kids[j].getBoundingClientRect())
      if (a > 4) out.push(`OVERLAP ${Math.round(a)}px² ${name(kids[i])} x ${name(kids[j])}`)
    }
    // 2. children leaking out of a non-scrolling box
    const scrolls = /auto|scroll/.test(s.overflowX + s.overflowY)
    if (!scrolls && e !== document.body && e !== document.documentElement) for (const k of kids) {
      const q = k.getBoundingClientRect()
      const d = Math.max(r.left - q.left, q.right - r.right, r.top - q.top, q.bottom - r.bottom)
      if (d > 1.5) out.push(`${/hidden|clip/.test(s.overflowX + s.overflowY) ? 'CLIPPED' : 'LEAK'} ${Math.round(d)}px ${name(k)} out of ${name(e)}`)
    }
    // 3. text clipped with no ellipsis
    if (e.children.length === 0 && e.textContent.trim() && /hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && s.textOverflow !== 'ellipsis' && !s.webkitLineClamp?.match(/\d/))
      out.push(`TEXTCUT ${name(e)} ${e.scrollWidth}>${e.clientWidth}`)
    // 4. past the viewport
    const inScroll = (() => { for (let x = e.parentElement; x; x = x.parentElement) { const z = getComputedStyle(x); if (/auto|scroll/.test(z.overflowX + z.overflowY)) return true } return false })()
    if (r.right > W + 1 || r.bottom > H + 1) if (!e.closest('[data-audit-skip]') && !scrolls && !inScroll) {
      const p = e.parentElement; if (p && p.getBoundingClientRect().right <= W + 1 && p.getBoundingClientRect().bottom <= H + 1) out.push(`OFFSCREEN ${name(e)} r=${Math.round(r.right)} b=${Math.round(r.bottom)}`)
    }
  }
  // 5. notes covering content (leaves with text, buttons, tags, canvases)
  const leaves = all.filter((e) => (e.children.length === 0 && e.textContent.trim()) || e.matches('button,.ptag,canvas,svg'))
  for (const n of document.querySelectorAll(notes)) {
    const nr = n.getBoundingClientRect()
    for (const l of leaves) if (area(nr, l.getBoundingClientRect()) > 6) out.push(`NOTE-COVERS ${name(n)} over ${name(l)}`)
    for (const m of document.querySelectorAll(notes)) if (m !== n && area(nr, m.getBoundingClientRect()) > 0 && n.compareDocumentPosition(m) & 4) out.push(`NOTE-NOTE ${name(n)} x ${name(m)}`)
  }
  // 6. readability: text under the floor, and how many titles end in an ellipsis
  const minPx = o.minPx || 12
  const textLeaves = all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
  const small = textLeaves.filter((e) => parseFloat(getComputedStyle(e).fontSize) < minPx - 0.01 && !e.matches(o.smallOk || '.q9note,.q9note *'))
  if (small.length) out.push(`SMALL ${small.length} text el(s) under ${minPx}px, e.g. ${small.slice(0, 4).map((e) => name(e) + ' ' + getComputedStyle(e).fontSize).join(' | ')}`)
  const cut = textLeaves.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis')
  if (cut.length > (o.maxCut ?? 3)) out.push(`ELLIPSIS ${cut.length} truncated text el(s), e.g. ${cut.slice(0, 4).map(name).join(' | ')}`)
  const uniq = [...new Set(out)]
  return `AUDIT ${uniq.length} finding(s)\n` + uniq.slice(0, o.max || 40).join('\n')
}

// Theme audit. Reads computed styles, so a fault counts however the board wrote it. Allowed colours,
// fonts, radii and corner cuts come from the live theme tokens; the type scale is the design system's.
// Each fault is { rule, what, on: { element: { n, eg } } }.
// Not seen: pixels inside a canvas, an image or an svg.
;window.THEME_AUDIT = (rootSel = 'body', o = {}) => {
  const SCALE = o.scale || [44, 28, 20, 17, 15, 14, 13, 12]
  const out = new Map()
  const px = (v) => parseFloat(v) || 0
  const name = (e, ps = '') => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${ps} "${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24)}"`
  // The kind of element: tag and first class, or its place in the nearest classed parent.
  const kind = (e) => { const c = typeof e.className === 'string' && e.className.trim().split(/\s+/)[0]; const t = e.tagName.toLowerCase(); return c ? `${t}.${c}` : e.parentElement ? `${kind(e.parentElement)}>${t}` : t }
  const add = (rule, what, who) => { const k = `${rule} ${what}`; const x = out.get(k) || { rule, what, on: {} }; const at = kind(who.e) + who.ps; (x.on[at] ||= { n: 0, eg: name(who.e, who.ps) }).n++; out.set(k, x) }

  // Any CSS colour to [r, g, b, a], painted on one canvas pixel.
  const cv = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
  const g = cv.getContext('2d', { willReadFrequently: true }), seen = new Map()
  const rgba = (c) => {
    if (!seen.has(c)) { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); seen.set(c, [...g.getImageData(0, 0, 1, 1).data]) }
    return seen.get(c)
  }
  const COLOR = /(?:rgba?|color|oklab|oklch|hsla?|lab|lch)\([^()]*\)|#[0-9a-f]{3,8}\b/gi
  const chroma = ([r, gg, b]) => Math.max(r, gg, b) - Math.min(r, gg, b)
  const coloured = (c) => { const v = rgba(c); return v[3] > 25 && chroma(v) > 40 }
  // a side line shows in a state colour at any width, in a neutral from 2px (owner, 22/12): 1px is a divider
  const lined = (c, w) => coloured(c) || (w >= 2 && rgba(c)[3] > 25)
  const hex = (c) => '#' + rgba(c).slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')

  // Theme tokens, resolved on a probe element.
  const names = new Set()
  const walk = (rules) => { for (const r of rules) { if (r.style) for (const p of r.style) if (p.startsWith('--')) names.add(p); if (r.cssRules) walk(r.cssRules) } }
  for (const s of document.styleSheets) if (!s.ownerNode?.dataset?.board) try { walk(s.cssRules) } catch { /* foreign sheet */ }
  const probe = document.createElement('i'); document.body.appendChild(probe)
  const ps = getComputedStyle(probe)
  const as = (prop, v) => { probe.style.setProperty(prop, ''); probe.style.setProperty(prop, v); return ps.getPropertyValue(prop) }
  const tokens = [], fonts = new Set(), cuts = new Set(), radii = new Set([0])
  const family = (f) => f.split(',')[0].replace(/["']/g, '').trim().toLowerCase()
  for (const n of names) {
    const v = ps.getPropertyValue(n).trim()
    if (!v) continue
    if (/^--font-/.test(n)) fonts.add(family(v))
    else if (/^--clip/.test(n)) cuts.add(as('clip-path', v))
    else if (/^--r-/.test(n)) radii.add(px(as('border-top-left-radius', v)))
    else if (CSS.supports('color', v)) tokens.push(rgba(as('color', v)))
  }
  probe.remove()
  // A colour fits when it is a token, or a tint of one toward a neutral token (color-mix in the theme does that).
  const uniq = [...new Map(tokens.filter((t) => t[3] > 250).map((t) => [t.join(), t])).values()]
  const neutral = uniq.filter((t) => chroma(t) <= 24)
  const near = (c, a, b) => {
    const d = [0, 1, 2].map((i) => b[i] - a[i]), l = d.reduce((x, v) => x + v * v, 0)
    const t = l ? Math.min(1, Math.max(0, d.reduce((x, v, i) => x + v * (c[i] - a[i]), 0) / l)) : 0
    return Math.hypot(...[0, 1, 2].map((i) => a[i] + t * d[i] - c[i])) < 6
  }
  const fits = new Map()
  const inTheme = (c) => {
    if (!fits.has(c)) { const v = rgba(c); fits.set(c, v[3] < 8 || (v[3] < 250 && chroma(v) <= 24) || uniq.some((a) => neutral.some((b) => near(v, a, b)))) }
    return fits.get(c)
  }

  const shown = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0 && r.width > 0 && r.height > 0 && (r.width > 1 || r.height > 1) }
  const skip = [o.notes || '.q9note', o.skip].filter(Boolean).join(',')
  const all = [...document.querySelectorAll(rootSel)].flatMap((r) => [r, ...r.querySelectorAll('*')])
    .filter((e) => !e.closest(skip) && !e.closest('script,style,template') && !e.parentElement?.closest('svg') && shown(e))
  const isBtn = (e) => e.matches('button,[role=button],.btn')
  // A list row that opens its detail is a button too, but it is a row: flat fill, no cut.
  const isRow = (e) => e.children.length > 1 && e.getBoundingClientRect().width >= 200
  const layers = (v) => v.split(/,(?![^(]*\))/).map((x) => x.trim())

  for (const e of new Set(all)) {
    const r = e.getBoundingClientRect()
    for (const pseudo of ['', '::before', '::after']) {
      const s = getComputedStyle(e, pseudo || undefined)
      if (pseudo && (s.content === 'none' || s.content === 'normal' || s.display === 'none')) continue
      const who = { e, ps: pseudo }
      const w = pseudo ? px(s.width) : r.width, h = pseudo ? px(s.height) : r.height
      const painted = e.tagName !== 'svg' && e.tagName !== 'CANVAS'

      // 1. side line: one vertical edge on a box, however it is drawn
      const bl = px(s.borderLeftWidth), br = px(s.borderRightWidth)
      for (const [side, a, b, c] of [['left', bl, br, s.borderLeftColor], ['right', br, bl, s.borderRightColor]]) {
        const other = side === 'left' ? s.borderRightColor : s.borderLeftColor
        if (a > 0 && w >= 40 && h >= 16 && lined(c, a) && (b === 0 || a > b || (coloured(c) && hex(other) !== hex(c)))) add('SIDE-LINE', `${side} border ${a}px ${hex(c)}`, who)
      }
      for (const l of s.boxShadow === 'none' ? [] : layers(s.boxShadow)) {
        const c = l.match(COLOR)?.[0], [x, y, blur] = l.replace(COLOR, '').match(/-?[\d.]+px/g).map(px)
        if (!c) continue
        if (blur === 0 && x !== 0 && y === 0 && Math.abs(x) <= 8 && w >= 40 && lined(c, Math.abs(x))) add('SIDE-LINE', `shadow edge ${x}px ${hex(c)}`, who)
        // 2. glow: a blurred light, on the box
        if (blur > 0 && glows(c)) add('GLOW', `box-shadow blur ${blur}px ${hex(c)}`, who)
      }
      const bar = (pseudo && s.position === 'absolute') || (!pseudo && e.children.length === 0 && !e.textContent.trim())
      const fill = [s.backgroundColor, ...(s.backgroundImage.match(COLOR) || [])].find((c) => lined(c, w))
      if (bar && w > 0 && w <= 6 && h >= 16 && fill) {
        const host = pseudo ? e : e.parentElement, hr = host.getBoundingClientRect()
        const left = pseudo ? px(s.left) : r.left - hr.left, right = pseudo ? px(s.right) : hr.right - r.right
        if (hr.width >= 40 && h >= hr.height * 0.6 && Math.min(Math.abs(left), Math.abs(right)) <= 8) add('SIDE-LINE', `${w}px bar ${hex(fill)}`, who)
      }
      const edge = s.backgroundImage.match(/linear-gradient\((?:to right|to left|90deg|270deg), ((?:rgba?|color)\([^()]*\)) 0(?:px|%), \1 ([\d.]+)px/)
      if (edge && +edge[2] <= 8 && !s.backgroundImage.includes('repeating') && lined(edge[1], +edge[2])) add('SIDE-LINE', `gradient edge ${edge[2]}px ${hex(edge[1])}`, who)

      // 2. glow: text, filter and radial light
      if (s.textShadow !== 'none') for (const l of layers(s.textShadow)) {
        const c = l.match(COLOR)?.[0], n = l.replace(COLOR, '').match(/-?[\d.]+px/g).map(px)
        if (c && n[2] > 0 && glows(c)) add('GLOW', `text-shadow blur ${n[2]}px ${hex(c)}`, who)
      }
      for (const m of s.filter.matchAll(/drop-shadow\(((?:rgba?|color)\([^()]*\)) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px\)/g)) if (+m[4] > 0 && glows(m[1])) add('GLOW', `drop-shadow blur ${m[4]}px ${hex(m[1])}`, who)
      if (/radial-gradient/.test(s.backgroundImage) && (s.backgroundImage.match(COLOR) || []).some(coloured)) add('GLOW', 'coloured radial gradient', who)

      // 3. corners: radius and cut from the theme, a filled or outlined button never square when the theme cuts
      if (painted) {
        const rad = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((v) => v.split(' ')[0])
        const dot = Math.abs(w - h) < 1 && w <= 12 && rad.every((v) => (v.endsWith('%') ? px(v) >= 50 : px(v) >= w / 2 - 0.5))
        const bad = dot ? undefined : rad.find((v) => px(v) > 0 && (v.endsWith('%') || !radii.has(px(v))))
        const paint = rgba(s.backgroundColor)[3] > 8 || s.backgroundImage !== 'none' || (px(s.borderTopWidth) > 0 && rgba(s.borderTopColor)[3] > 8) || s.boxShadow !== 'none'
        if (bad && paint) add('CORNER', `radius ${bad} is not a theme corner`, who)
        if (paint && s.clipPath.startsWith('polygon') && !cuts.has(s.clipPath)) add('CORNER', `cut ${s.clipPath.slice(0, 60)} is not a theme cut`, who)
        const filled = rgba(s.backgroundColor)[3] > 200
        const outlined = ['Top', 'Right', 'Bottom', 'Left'].every((k) => px(s[`border${k}Width`]) > 0 && rgba(s[`border${k}Color`])[3] > 8)
        if (!pseudo && isBtn(e) && !isRow(e) && [...cuts].some((c) => c !== 'none') && s.clipPath === 'none' && !bad && !dot && (filled || outlined)) add('CORNER', `${filled ? 'filled' : 'outline'} button with no cut corner`, who)
      }

      // 4. type and font, on text the element holds itself
      const text = pseudo ? /[\p{L}\p{N}]/u.test(s.content) : [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      if (text) {
        const f = Math.round(px(s.fontSize) * 100) / 100
        if (!SCALE.includes(f)) add('TYPE', f < 12 ? `${f}px is under 12px` : `${f}px is not in the type scale`, who)
        if (fonts.size && !fonts.has(family(s.fontFamily))) add('FONT', `${family(s.fontFamily)} is not a theme font`, who)
      }

      // 5. colours
      if (painted) {
        const used = [[text, s.color], [true, s.backgroundColor], [s.backgroundImage !== 'none', s.backgroundImage], [s.boxShadow !== 'none', s.boxShadow]]
        for (const k of ['Top', 'Right', 'Bottom', 'Left']) used.push([px(s[`border${k}Width`]) > 0, s[`border${k}Color`]])
        for (const c of new Set(used.filter(([on]) => on).flatMap(([, v]) => v.match(COLOR) || []))) if (!inTheme(c)) add('COLOUR', `${hex(c)} is not a theme colour`, who)
      }
    }
  }

  // 6. more than two visible buttons side by side. Pickers (tabs, segments, switches) and the ⋯ button do not count.
  const PICK = '[role=tab],[role=radio],[role=switch],[role=option],[role=menuitem],[aria-pressed],[aria-selected],[aria-current]'
  const PICKER = `[role=tablist],[role=radiogroup],[role=menu],[role=listbox],.seg${o.pickers ? ',' + o.pickers : ''}`
  const acts = [...new Set(all)].filter((e) => isBtn(e) && !e.parentElement?.closest('button,[role=button],.btn') && !e.matches(PICK) && !e.closest(PICKER) && !/^[⋯…]?$/.test(e.textContent.trim()))
  const rows = new Map()
  for (const b of acts) {
    const m = b.getBoundingClientRect(), y = (m.top + m.bottom) / 2
    for (let p = b.parentElement, i = 0; p && i < 4; p = p.parentElement, i++) {
      const mates = acts.filter((x) => p.contains(x) && ((q) => q.top < y && q.bottom > y)(x.getBoundingClientRect()))
      if (mates.length > 2) { rows.set(p, mates); break }
      if (p.getBoundingClientRect().height > 90) break
    }
  }
  for (const [p, mates] of rows) add('BUTTONS', `${mates.length} in a row: ${mates.map((x) => x.textContent.trim().slice(0, 16)).join(' | ')}`, { e: p, ps: '' })

  return [...out.values()].sort((a, b) => a.rule.localeCompare(b.rule))

  function glows(c) { const v = rgba(c); return v[3] > 12 && (chroma(v) > 40 || Math.min(...v.slice(0, 3)) > 120) }
}
