import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { feed, type Snapshot } from './feed'
import type { DataSource } from './source'

export type { Snapshot } from './feed'

export const DataContext = createContext<DataSource | null>(null)

export function useSource() {
  const src = useContext(DataContext)
  if (!src) throw new Error('DataContext missing')
  return src
}

export const useSnapshot = (): Snapshot | null => useFeed()[0]

// The app's whole snapshot for leaf UI (the confirm sheet's account pick, item_313): no
// second feed, and null outside the app (tests, shots).
export const SnapContext = createContext<Snapshot | null>(null)
export const useAppSnapshot = () => useContext(SnapContext)

// Slow fallback poll while the core change stream is on (item_378).
export const STREAM_POLL = 60_000

// Loads every section, then polls while the page is visible when the source asks
// for it. With a change stream the feed refetches the sections each event names and
// polls only every STREAM_POLL. Hidden pages stop polling, close the stream and refetch
// everything on return. The second value refetches at once (after a live action).
export function useFeed(): [Snapshot | null, () => Promise<void>] {
  const src = useSource()
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const now = useRef<() => Promise<void>>(async () => {})
  useEffect(() => {
    let live = true
    const refresh = feed(src, (s) => { if (live) setSnap(s) })
    now.current = () => refresh()
    void refresh()
    if (!src.poll) return () => { live = false }
    const every = src.stream ? STREAM_POLL : src.poll
    let timer: ReturnType<typeof setInterval> | undefined
    let close: (() => void) | undefined
    const start = () => {
      timer ??= setInterval(() => void refresh(), every)
      close ??= src.stream?.({ hello: () => void refresh(), sections: (n) => void refresh(n), error: () => void refresh() })
    }
    const stop = () => {
      clearInterval(timer)
      timer = undefined
      close?.()
      close = undefined
    }
    const onVis = () => {
      if (document.visibilityState === 'hidden') return stop()
      void refresh()
      start()
    }
    if (document.visibilityState !== 'hidden') start()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      live = false
      stop()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [src])
  return [snap, useCallback(() => now.current(), [])]
}
