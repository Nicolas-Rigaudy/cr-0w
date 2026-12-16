// Polls the supervisor's status feed (item_416) while the page is visible. Undefined until the
// first answer, and when the core has no supervisor. A failed poll keeps the last answer.
import { useEffect, useState } from 'react'
import type { SupervisorFeed } from './supervisorCard'
import { useSource } from './useData'

const FEED_MS = 15000

export function useSupervisorFeed(): SupervisorFeed | undefined {
  const src = useSource()
  const [feed, setFeed] = useState<SupervisorFeed | undefined>(undefined)
  useEffect(() => {
    const load = src.supervisorStatus?.bind(src)
    if (!load) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      clearTimeout(timer)
      try {
        const f = await load()
        if (live) setFeed(f)
      } catch { /* core away: keep the last answer */ }
      if (live && document.visibilityState !== 'hidden') timer = setTimeout(tick, FEED_MS)
    }
    const onVis = () => { if (document.visibilityState !== 'hidden') void tick(); else clearTimeout(timer) }
    void tick()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      live = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [src])
  return feed
}
