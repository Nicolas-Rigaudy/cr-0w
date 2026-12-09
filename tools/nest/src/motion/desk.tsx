// Desk live motion (item_405): the approved 23-pin map built into the real Desk.
// Every effect runs on a real signal of the feed. CSS keys each rule on
// <html data-motion="live">, so prefers-reduced-motion and the calm setting keep Desk still.
import { useLayoutEffect } from 'react'
import { useMedia } from '../ui/useMedia'
import './desk.css'

export const SERVO = 'cubic-bezier(.55,0,.12,1.22)'
const REDUCED = '(prefers-reduced-motion: reduce)'
// Calm level: localStorage nest.motion = 'calm'. Settings has no control for it yet.
const CALM_KEY = 'nest.motion'

const calm = () => {
  try { return localStorage.getItem(CALM_KEY) === 'calm' } catch { return false }
}

// True when motion must stay still. Writes the level on <html> before paint.
export function useMotion(): boolean {
  const still = useMedia(REDUCED) || calm()
  useLayoutEffect(() => { document.documentElement.dataset.motion = still ? 'still' : 'live' }, [still])
  return still
}

export const themeOf = () => (document.documentElement.dataset.theme ?? 'cyber') as 'cyber' | 'gundam' | 'modern'
