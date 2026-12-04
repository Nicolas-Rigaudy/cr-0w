import { useRef } from 'react'

// Mouse drag pans a zoomed image's scroll box (item_350); touch keeps native scrolling.
// Shared by the Inbox stage and the chat image viewer (item_356).
export function usePan(zoom: boolean) {
  const at = useRef<{ x: number; y: number; l: number; t: number } | null>(null)
  if (!zoom) return {}
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse') return
      const el = e.currentTarget
      at.current = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop }
      el.setPointerCapture?.(e.pointerId)
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const g = at.current
      if (!g) return
      e.currentTarget.scrollLeft = g.l - (e.clientX - g.x)
      e.currentTarget.scrollTop = g.t - (e.clientY - g.y)
    },
    onPointerUp: () => { at.current = null },
  }
}
