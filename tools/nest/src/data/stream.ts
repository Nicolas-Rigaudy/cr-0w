// Core change stream (item_378): GET /api/stream sends server-sent events. "hello" opens
// the stream, "sections" names the sections whose version moved. EventSource retries a
// dropped connection by itself but stops for good on an error status (a proxy 502 while
// core restarts): this client then opens a new one after a growing delay.

export interface StreamHandlers {
  // The stream is open: refetch everything once, changes may have been missed.
  hello(): void
  // These sections changed: refetch them.
  sections(names: string[]): void
  // The stream dropped: check the core once, the page may be down.
  error(): void
}

export interface StreamOptions {
  open?: (url: string) => EventSource
  backoff?: readonly number[] // reconnect delays in ms, the last one repeats
}

export const BACKOFF = [1000, 2000, 5000, 10000] as const

// Listens until the returned function is called.
export function listen(url: string, on: StreamHandlers, opts: StreamOptions = {}): () => void {
  const open = opts.open ?? ((u: string) => new EventSource(u))
  const delays = opts.backoff ?? BACKOFF
  let es: EventSource | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let tries = 0
  let closed = false
  const connect = () => {
    timer = undefined
    if (closed) return
    const s = (es = open(url))
    s.addEventListener('hello', () => {
      tries = 0
      on.hello()
    })
    s.addEventListener('sections', (e) => {
      try {
        const names = (JSON.parse((e as MessageEvent<string>).data) as { sections?: unknown }).sections
        if (Array.isArray(names) && names.length) on.sections(names.filter((n): n is string => typeof n === 'string'))
      } catch { /* a malformed event changes nothing */ }
    })
    s.onerror = () => {
      on.error()
      if (s.readyState !== 2 || closed) return // CONNECTING: the browser retries on its own
      s.close()
      timer = setTimeout(connect, delays[Math.min(tries++, delays.length - 1)])
    }
  }
  connect()
  return () => {
    closed = true
    clearTimeout(timer)
    es?.close()
  }
}
