// I1 (item_405): wires down the right edge of the Desk panes, from a session row to the runs it opened
// (children section, item_411). A packet runs along a wire on each child event: down on a start, back up
// with the outcome colour otherwise. Rows carry data-sess (session_id) and data-run (run id).
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { linksOf, packetDown, type Child } from './childLinks'

type Wire = { key: string; d: string }
type Packet = { key: string; d: string; down: boolean; state: string }

const visible = (el: HTMLElement) => {
  const r = el.getBoundingClientRect(), list = el.closest('.mlist')?.getBoundingClientRect()
  return r.height > 0 && (!list || (r.bottom > list.top + 4 && r.top < list.bottom - 4))
}

export function Wires({ box, children }: { box: RefObject<HTMLElement | null>; children: Child[] }) {
  const [wires, setWires] = useState<Wire[]>([])
  const [packets, setPackets] = useState<Packet[]>([])
  const seen = useRef<Map<string, string> | null>(null)
  const links = linksOf(children)
  const sig = links.map((l) => `${l.parent}>${l.child}`).join(',')

  // Wire paths, from the rows' positions in the panes box (scroll included).
  const measure = () => {
    const el = box.current
    if (!el) return
    const o = el.getBoundingClientRect()
    const rowOf = (attr: string, v: string) => [...el.querySelectorAll<HTMLElement>(`[${attr}="${CSS.escape(v)}"]`)].find(visible)
    const out: Wire[] = []
    const parents = [...new Set(links.map((l) => l.parent))]
    parents.forEach((p, lane) => {
      const pr = rowOf('data-sess', p)
      if (!pr) return
      const a = pr.getBoundingClientRect()
      const x = a.right - o.left - 4 - lane * 5, py = a.top - o.top + el.scrollTop + a.height / 2
      for (const l of links.filter((k) => k.parent === p)) {
        const cr = rowOf('data-run', l.child)
        if (!cr) continue
        const b = cr.getBoundingClientRect(), cy = b.top - o.top + el.scrollTop + b.height / 2
        out.push({ key: `${p}>${l.child}`, d: `M ${x - 10} ${py} H ${x} V ${cy} H ${x - 10}` })
      }
    })
    setWires((w) => (JSON.stringify(w) === JSON.stringify(out) ? w : out))
  }

  useLayoutEffect(measure)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => measure())
    ro.observe(el)
    el.addEventListener('scroll', measure, true)
    return () => { ro.disconnect(); el.removeEventListener('scroll', measure, true) }
  }, [box, sig])

  // A packet per child event seen after the first render.
  useEffect(() => {
    const first = !seen.current
    const prev = seen.current ?? new Map<string, string>()
    const next = new Map(links.map((l) => [l.child, l.stamp]))
    seen.current = next
    if (first) return
    const fresh = links.filter((l) => prev.get(l.child) !== l.stamp)
    if (!fresh.length) return
    const add: Packet[] = []
    for (const l of fresh) {
      const w = wires.find((x) => x.key === `${l.parent}>${l.child}`)
      if (w) add.push({ key: `${w.key}@${l.stamp}`, d: w.d, down: packetDown(l.state), state: l.state })
    }
    if (add.length) setPackets((p) => [...p, ...add])
  })

  if (!wires.length && !packets.length) return null
  return (
    <div className="mx-wires" aria-hidden="true">
      <svg>{wires.map((w) => <path key={w.key} d={w.d} />)}</svg>
      {packets.map((p) => (
        <i key={p.key} className={`mx-pk ${p.down ? 'down' : 'up'} s-${p.state}`} style={{ offsetPath: `path('${p.d}')` }}
          onAnimationEnd={() => setPackets((x) => x.filter((y) => y.key !== p.key))} />
      ))}
    </div>
  )
}
