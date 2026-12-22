import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { isStop, mergeMsgs, type ButlerApi, type ButlerAsk, type ButlerMsg, type Surface } from './butler'
import type { AskAnswer } from './live'
import { useSource } from './useData'

export interface Butler {
  messages: ButlerMsg[]
  partial: string
  busy: boolean
  account: string
  error: string
  // Open asks, oldest first: each waits on Allow or Deny, or on answers (AskUserQuestion).
  asks: ButlerAsk[]
  answer(id: string, allow: boolean, answers?: AskAnswer[]): Promise<void>
  // account: undefined keeps the current one, '' means auto.
  say(text: string, surface: Surface, account?: string): Promise<void>
  // Stop the running reply, as Escape does in a terminal. Undefined when the thread has no stop.
  stop?: () => Promise<void>
  // Start over: CR-0W forgets the conversation and the view empties.
  clear(): Promise<void>
  // Phone and Fold chat sheet: the header badge opens it, a phone message opens it too.
  sheet: boolean
  setSheet(open: boolean): void
}

const BUSY_MS = 400
const IDLE_MS = 15000

// One conversation, polled by seq. Fast while a reply is on its way, slow when idle,
// stopped while the page is hidden. The supervisor thread (item_415) reads the same way.
export function useButlerState(api: ButlerApi | undefined, conv: string): Butler | null {
  const [msgs, setMsgs] = useState<ButlerMsg[]>([])
  const [partial, setPartial] = useState('')
  const [busy, setBusy] = useState(false)
  const [account, setAccount] = useState('')
  const [error, setError] = useState('')
  const [asks, setAsks] = useState<ButlerAsk[]>([])
  const [sheet, setSheet] = useState(false)
  const last = useRef(0)
  const cleared = useRef(0)
  const kick = useRef<() => void>(() => {})

  useEffect(() => {
    if (!api) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let fast = false
    const tick = async () => {
      clearTimeout(timer)
      try {
        const v = await api.get(conv, last.current)
        if (!live) return
        // Cleared elsewhere (the phone, another tab): drop what the clear hid.
        if ((v.cleared ?? 0) > cleared.current) {
          const c = (cleared.current = v.cleared ?? 0)
          setMsgs((h) => h.filter((m) => m.seq > c))
        }
        if (v.messages.length) {
          last.current = Math.max(last.current, ...v.messages.map((m) => m.seq))
          setMsgs((h) => mergeMsgs(h, v.messages))
        }
        setPartial(v.partial ?? '')
        setBusy(v.busy)
        setAccount(v.account ?? '')
        setAsks(v.asks ?? [])
        setError('')
        fast = v.busy || !!v.asks?.length
      } catch (e) {
        if (live) setError((e as Error).message)
      }
      if (live && document.visibilityState !== 'hidden') timer = setTimeout(tick, fast ? BUSY_MS : IDLE_MS)
    }
    kick.current = () => { fast = true; void tick() }
    const onVis = () => { if (document.visibilityState !== 'hidden') void tick(); else clearTimeout(timer) }
    void tick()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      live = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [api, conv])

  const stop = useCallback(async () => {
    if (!api?.interrupt) return
    try {
      await api.interrupt(conv)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
    kick.current()
  }, [api, conv])

  const say = useCallback(async (text: string, surface: Surface, acct?: string) => {
    if (!api) return
    if (api.interrupt && isStop(text)) return stop()
    if (surface === 'phone') setSheet(true)
    try {
      const m = await api.say(conv, text, surface, acct)
      setMsgs((h) => mergeMsgs(h, [m]))
      setBusy(true)
      setError('')
      kick.current()
    } catch (e) {
      setError((e as Error).message)
    }
  }, [api, conv, stop])

  const clear = useCallback(async () => {
    if (!api) return
    try {
      const v = await api.clear(conv)
      cleared.current = v.cleared ?? v.last
      last.current = Math.max(last.current, v.last)
      setMsgs(v.messages) // what the butler had not read opens the new chat
      setPartial('')
      setBusy(v.busy)
      setError('')
      if (v.busy) kick.current()
    } catch (e) {
      setError((e as Error).message)
    }
  }, [api, conv])

  const answer = useCallback(async (id: string, allow: boolean, answers?: AskAnswer[]) => {
    if (!api) return
    setAsks((h) => h.filter((a) => a.id !== id))
    try {
      await api.answer(conv, id, allow, answers)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
    kick.current()
  }, [api, conv])

  if (!api) return null
  return { messages: msgs, partial, busy, account, error, asks, answer, say, stop: api.interrupt && stop, clear, sheet, setSheet }
}

const ButlerContext = createContext<Butler | null>(null)

// The rail, the phone sheet and Desk share one poller on conversation "main".
export function ButlerProvider({ children }: { children: ReactNode }) {
  const b = useButlerState(useSource().butler, 'main')
  return createElement(ButlerContext.Provider, { value: b }, children)
}

export const useButler = () => useContext(ButlerContext)
