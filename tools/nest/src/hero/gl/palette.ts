// Head palette (item_305): the live head's colours come from `--head-*` tokens on <html>.
// A theme that sets none keeps the original cyber head, so modern and cyber render as before.
type RGB = [number, number, number]

// Shader uK[] order. Defaults are the colours the shader had before tokens.
export const HEAD_PAL: readonly { css: string; fb: RGB }[] = [
  { css: '--head-shell-lo', fb: [52, 36, 112] },
  { css: '--head-shell-hi', fb: [220, 196, 255] },
  { css: '--head-groove', fb: [44, 32, 96] },
  { css: '--head-inset', fb: [60, 46, 130] },
  { css: '--head-glass', fb: [70, 50, 150] },
  { css: '--head-grille', fb: [120, 96, 200] },
  { css: '--head-trim-lo', fb: [34, 26, 80] },
  { css: '--head-trim-hi', fb: [150, 140, 220] },
  { css: '--head-eye', fb: [192, 92, 255] },
  { css: '--head-hi', fb: [255, 236, 255] },
  { css: '--head-glow', fb: [46, 242, 255] },
  { css: '--head-frame', fb: [79, 195, 255] },
  { css: '--head-crest', fb: [79, 195, 255] },
  { css: '--head-shadow', fb: [20, 20, 50] },
]

export interface HeadPalette { k: Float32Array; bloom: number; ink: number }

export const DEFAULT_HEAD: HeadPalette = {
  k: new Float32Array(HEAD_PAL.flatMap((p) => p.fb.map((v) => v / 255))),
  bloom: 1,
  ink: 1.5,
}

let probe: CanvasRenderingContext2D | null | undefined

// Any CSS colour to RGB through a 2D context (hex, rgb(), named).
export function cssColour(v: string, fb: RGB): RGB {
  v = v.trim()
  probe ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!v || !probe) return fb
  probe.fillStyle = '#000'; probe.fillStyle = v
  const s = String(probe.fillStyle)
  if (s.startsWith('#')) { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
  const m = s.match(/[\d.]+/g)
  return m ? [+m[0], +m[1], +m[2]] : fb
}

// The painted theme's head palette. `--head-bloom` (0..1) scales the glow; light canvases want less.
// `--head-ink` multiplies glyph alpha (default 1.5): thin glyphs need more on a light canvas.
export function readHeadPalette(el: Element = document.documentElement): HeadPalette {
  const cs = getComputedStyle(el)
  const k = new Float32Array(HEAD_PAL.length * 3)
  HEAD_PAL.forEach((p, i) => {
    const c = cssColour(cs.getPropertyValue(p.css), p.fb)
    k[3 * i] = c[0] / 255; k[3 * i + 1] = c[1] / 255; k[3 * i + 2] = c[2] / 255
  })
  const b = parseFloat(cs.getPropertyValue('--head-bloom'))
  const ink = parseFloat(cs.getPropertyValue('--head-ink'))
  return { k, bloom: Number.isFinite(b) ? Math.max(0, Math.min(1, b)) : 1, ink: Number.isFinite(ink) ? Math.max(0.5, Math.min(4, ink)) : 1.5 }
}
