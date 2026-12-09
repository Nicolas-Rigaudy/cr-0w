import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useFreeZoom } from './useFreeZoom'

// Large pop-up for one image over a dimmed page (item_356, free zoom since item_395): the wheel or a pinch
// zooms around the pointer, a drag pans, Reset returns to fit. Esc or ✕ closes.
export function ImageViewer({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const z = useFreeZoom(src)
  useEffect(() => {
    // Capture on window runs before the page's own Escape handlers (Inbox wide view, reader back):
    // the viewer takes the key so Esc closes only the viewer.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose() } }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onClose])
  return createPortal(
    <>
    <div className="imgv-scrim" onClick={onClose} aria-hidden="true" />
    <div className="imgv bz" role="dialog" aria-modal="true" aria-label={`Image ${name}`}>
      <div className="imgv-bar">
        <button type="button" className="btn imgv-x" onClick={onClose} aria-label="Close">✕</button>
        <b className="imgv-n">{name}</b>
        <span className="imgv-sp" />
        <span className="bz-zoom" role="group" aria-label="Zoom">
          <button type="button" className="btn" aria-label="Zoom out" onClick={z.zoomOut}>−</button>
          <span className="num bz-pct" aria-live="polite">{z.pct ?? '–'}%</span>
          <button type="button" className="btn" aria-label="Zoom in" onClick={z.zoomIn}>+</button>
          <button type="button" className="btn bz-reset" onClick={z.reset} disabled={z.pct === z.fitPct}>Reset</button>
        </span>
      </div>
      <div className="bz-c">
        <div className="bz-box" ref={z.box} {...z.handlers}>
          <img key={src} src={src} alt={name} draggable={false} onLoad={z.onLoad} style={z.style} />
        </div>
      </div>
    </div>
    </>,
    document.body,
  )
}
