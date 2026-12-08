import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

// Free zoom for the ask pop-up (item_395): the wheel or a pinch zooms around the pointer to any
// level, a drag pans, reset returns to fit. No Fit / 1:1 toggle. The image sits at its natural
// size under a translate + scale, so any level from far below fit to far above 1:1 is one transform.

export interface View { k: number; x: number; y: number }

const MIN = 0.05 // of natural size
const MAX = 16

// fitOf centres the image in the box at the largest scale that shows all of it.
export function fitOf(box: { w: number; h: number }, img: { w: number; h: number }, pad = 12): View {
  const k = Math.min((box.w - 2 * pad) / img.w, (box.h - 2 * pad) / img.h)
  return { k, x: (box.w - img.w * k) / 2, y: (box.h - img.h * k) / 2 }
}

// zoomAt scales by f and keeps the point (cx, cy) of the box under the pointer.
export function zoomAt(v: View, f: number, cx: number, cy: number, min = MIN, max = MAX): View {
  const k = Math.min(max, Math.max(min, v.k * f))
  const r = k / v.k
  return { k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r }
}

export function useFreeZoom(src: string | undefined) {
  const box = useRef<HTMLDivElement>(null)
  const [img, setImg] = useState<{ src: string; w: number; h: number }>()
  const [view, setView] = useState<View>()
  // fitted: the view follows the box size until the owner zooms or pans.
  const fitted = useRef(true)
  const size = img && img.src === src ? img : undefined

  const fit = useCallback(() => {
    const el = box.current
    if (!el || !size) return
    fitted.current = true
    setView(fitOf({ w: el.clientWidth, h: el.clientHeight }, size))
  }, [size])

  useLayoutEffect(() => { fit() }, [fit])
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { if (fitted.current) fit() })
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])

  const at = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const by = (f: number, cx?: number, cy?: number) => {
    const el = box.current
    if (!el) return
    fitted.current = false
    setView((v) => v && zoomAt(v, f, cx ?? el.clientWidth / 2, cy ?? el.clientHeight / 2))
  }

  // The wheel needs a non-passive listener to keep the page from scrolling.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const [cx, cy] = at(e)
      // Trackpad pinch arrives as ctrl+wheel with small deltas; a mouse wheel notch is ~100.
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      by(Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0015)), cx, cy)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  // Pointers: one drags to pan, two pinch around their middle.
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number } | null>(null)
  const moved = useRef(false)
  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      e.currentTarget.setPointerCapture?.(e.pointerId)
      moved.current = false
      if (pts.current.size === 2) {
        const [a, b] = [...pts.current.values()]
        pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) }
      }
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const p = pts.current.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x
      const dy = e.clientY - p.y
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (Math.abs(dx) + Math.abs(dy) > 0) { moved.current = true; fitted.current = false }
      if (pts.current.size === 2 && pinch.current) {
        const [a, b] = [...pts.current.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        const [cx, cy] = at({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 })
        if (pinch.current.d > 0) by(d / pinch.current.d, cx, cy)
        pinch.current = { d }
        return
      }
      if (pts.current.size === 1) setView((v) => v && { ...v, x: v.x + dx, y: v.y + dy })
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      pts.current.delete(e.pointerId)
      if (pts.current.size < 2) pinch.current = null
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      pts.current.delete(e.pointerId)
      if (pts.current.size < 2) pinch.current = null
    },
  }

  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const t = e.currentTarget
    if (src) setImg({ src, w: t.naturalWidth, h: t.naturalHeight })
  }
  const style: React.CSSProperties | undefined = size && view
    ? { width: size.w, height: size.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }
    : { visibility: 'hidden' }

  return {
    box, handlers, onLoad, style,
    /** The zoom level as a percent of the image's own pixels. */
    pct: view ? Math.round(view.k * 100) : undefined,
    fitPct: size && box.current ? Math.round(fitOf({ w: box.current.clientWidth, h: box.current.clientHeight }, size).k * 100) : undefined,
    zoomIn: () => by(1.25),
    zoomOut: () => by(0.8),
    reset: fit,
    /** True right after a drag, so the click that ends a pan does nothing else. */
    dragged: () => moved.current,
  }
}
