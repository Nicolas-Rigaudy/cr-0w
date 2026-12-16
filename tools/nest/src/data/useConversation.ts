import { useCallback, useEffect, useRef, useState } from 'react'
import { chatKey, type ChatTarget, type Entry } from './conversation'
import { useSource } from './useData'

// The chat of one target (item_177): the last 50 entries, then a read every few seconds
// from the cursor that appends what came after. A reset reloads the tail. "Earlier"
// pages back with the before cursor. Hidden pages stop reading, and so does an ended run.
// While the session works or waits on the owner (fast) the reads come every second, as the
// terminal view does (item_332); an idle chat keeps the slow pace.
export const CHAT_POLL = 3000
export const CHAT_FAST = 1000

export const chatDelay = (fast: boolean) => (fast ? CHAT_FAST : CHAT_POLL)

// A live target polls when the source does; an ended run (run target) is read once.
export const pollsOf = (t: ChatTarget, poll?: number | boolean) => !!poll && !('run' in t)

export interface ConversationView {
  entries: Entry[]
  account: string
  error: string
  loading: boolean
  more: boolean
  earlier: () => Promise<void>
  refresh: () => Promise<void>
}

export function useConversation(target: ChatTarget, fast = false): ConversationView {
  const src = useSource()
  const key = chatKey(target)
  const poll = pollsOf(target, src.poll)
  const [entries, setEntries] = useState<Entry[]>([])
  const [account, setAccount] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const st = useRef({ next: '', before: '', key: '', busy: false })
  const tgt = useRef(target)
  tgt.current = target
  const pace = useRef(fast)
  pace.current = fast
  const kick = useRef<() => void>(() => {})

  const read = useCallback(async () => {
    const s = st.current
    if (s.busy) return
    s.busy = true
    const k = s.key
    try {
      const p = await src.conversation(tgt.current, s.next ? { cursor: s.next } : { tail: 50 })
      if (st.current.key !== k) return
      if (p.reset_required) {
        s.next = ''
        return
      }
      const first = !s.next
      if (first) {
        // cdx has_more on a tail page speaks of later turns; older ones exist when a
        // before cursor comes back.
        s.before = p.before_cursor ?? ''
        setMore(!!s.before)
        setEntries(p.entries)
      } else if (p.entries.length) {
        setEntries((l) => {
          const seen = new Set(l.map((e) => e.id))
          return [...l, ...p.entries.filter((e) => !seen.has(e.id))]
        })
      }
      if (p.next_cursor) s.next = p.next_cursor
      setAccount(p.account)
      setError('')
    } catch (e) {
      if (st.current.key === k) setError(e instanceof Error ? e.message : String(e))
    } finally {
      s.busy = false
      if (st.current.key === k) setLoading(false)
    }
  }, [src])

  const earlier = useCallback(async () => {
    const s = st.current
    if (!s.before) return
    const k = s.key
    try {
      const p = await src.conversation(tgt.current, { before: s.before })
      if (st.current.key !== k) return
      s.before = p.before_cursor ?? ''
      setMore(!!s.before && p.entries.length > 0)
      setEntries((l) => {
        const seen = new Set(l.map((e) => e.id))
        return [...p.entries.filter((e) => !seen.has(e.id)), ...l]
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [src])

  useEffect(() => {
    st.current = { next: '', before: '', key, busy: false }
    setEntries([]); setError(''); setLoading(true); setMore(false)
    void read()
    let timer: ReturnType<typeof setTimeout> | undefined
    let on = false
    const tick = () => { timer = undefined; void read(); if (on) timer = setTimeout(tick, chatDelay(pace.current)) }
    const start = () => { on = true; timer ??= setTimeout(tick, chatDelay(pace.current)) }
    const stop = () => { on = false; clearTimeout(timer); timer = undefined }
    // A switch to fast reads now and keeps the fast pace from there.
    kick.current = () => { if (!on) return; clearTimeout(timer); timer = undefined; tick() }
    const onVis = () => {
      if (document.visibilityState === 'hidden') return stop()
      void read()
      start()
    }
    if (poll && document.visibilityState !== 'hidden') start()
    if (poll) document.addEventListener('visibilitychange', onVis)
    return () => {
      st.current.key = ''
      kick.current = () => {}
      stop()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [key, read, src, poll])

  useEffect(() => { if (fast) kick.current() }, [fast])

  return { entries, account, error, loading, more, earlier, refresh: read }
}
