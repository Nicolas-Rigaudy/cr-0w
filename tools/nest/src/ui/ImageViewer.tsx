import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePan } from './usePan'

// Full-screen image viewer (item_356, the viewer board of item_350): fit by default, 1:1
// pixels on demand with a mouse drag to pan, Esc or ✕ closes.
export function ImageViewer({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const [one, setOne] = useState(false)
  const [size, setSize] = useState<[number, number] | null>(null)
  const pan = usePan(one)
  useEffect(() => {
    // Capture on window runs before the page's own Escape handlers (Inbox wide view, reader back):
    // the viewer takes the key so Esc closes only the viewer.
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose() }
      else if (e.key === 'z' || e.key === 'Z') setOne((o) => !o)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onClose])
  return createPortal(
    <div className="imgv" role="dialog" aria-modal="true" aria-label={`Image ${name}`}>
      <div className="imgv-bar">
        <button type="button" className="btn imgv-x" onClick={onClose} aria-label="Close">✕</button>
        <b className="imgv-n">{name}</b>
        {size && <span className="imgv-k">{size[0]}×{size[1]} · {one ? '1:1' : 'fit'}</span>}
        <span className="imgv-sp" />
        <span className="imgv-seg" role="radiogroup" aria-label="Image size">
          <button type="button" role="radio" aria-checked={!one} className={one ? '' : 'on'} onClick={() => setOne(false)}>Fit</button>
          <button type="button" role="radio" aria-checked={one} className={one ? 'on' : ''} onClick={() => setOne(true)}>1:1</button>
        </span>
      </div>
      <div className={`imgv-c${one ? ' one' : ''}`} {...pan} onClick={one ? undefined : (e) => { if (e.target === e.currentTarget) onClose() }}>
        <img src={src} alt={name} draggable={false} onClick={one ? undefined : () => setOne(true)} onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />
      </div>
    </div>,
    document.body,
  )
}
