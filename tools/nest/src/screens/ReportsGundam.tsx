// Reports in the gundam theme (item_304, design-system/reports): kind filters in the header,
// one tile per ritual, the settled list as a plate with a WAIT footer, and a reader plate
// with stat cards, the rendered note and its actions pinned at the bottom.
import { useEffect, useState, type ReactNode } from 'react'
import {
  blocksOf, commas, dayOf, metaOf, RITUAL, spansOf, stamp, statsOf, TAG, titleOf,
  type Kind, type Report, type Tile,
} from '../data/reports'
import type { Snapshot } from '../data/useData'
import { ago } from '../format'
import { Link, navigate } from '../router'
import { Sheet } from '../ui/Sheet'
import { LAPTOP, useMedia } from '../ui/useMedia'
import { bodyOf, Inline, useReports, type R } from './Reports'

const SEG: Kind[] = ['afk', 'retro', 'weekly', 'brief', 'daily', 'eod']
// Section headings of a retro note carry their state.
const HEAD_TAG: Record<string, [string, string]> = { applied: ['DONE', 'd'], proposed: ['PROP', 'x'] }

const T = ({ tag, tone }: { tag: string; tone: string }) => <span className="og-tag" data-tone={tone}>{tag}</span>

function copyOf(r: R, x: Report) {
  return () => {
    void navigator.clipboard?.writeText(x.body).then(() => r.setSaid({ text: 'Copied' }), () => r.setSaid({ text: 'Copy failed', f: true }))
  }
}

function useMenu(k: string | undefined) {
  const [menu, setMenu] = useState(false)
  useEffect(() => { setMenu(false) }, [k])
  return [menu, setMenu] as const
}

function More({ r, x }: { r: R; x: Report }) {
  const [menu, setMenu] = useMenu(x.id)
  const run = (f: () => void) => () => { f(); setMenu(false) }
  const items: Array<[string, () => void]> = [
    ['Copy title', run(() => { void navigator.clipboard?.writeText(titleOf(x)) })],
    ['Copy note', run(copyOf(r, x))],
  ]
  if (x.kind === 'afk') items.push(['Open runs', run(() => navigate('/ops'))])
  if (x.link) items.push(['Open in vault', run(() => { window.open(x.link, '_blank') })])
  return (
    <span className="og-mw">
      <button type="button" className="btn og-more" aria-label={`More on ${titleOf(x)}`} aria-haspopup="menu" aria-expanded={menu} onClick={(e) => { e.stopPropagation(); setMenu(!menu) }}>⋯</button>
      {menu && <div className="og-menu" role="menu">{items.map(([t, f]) => <button key={t} type="button" role="menuitem" onClick={f}>{t}</button>)}</div>}
    </span>
  )
}

function Foot({ r, t }: { r: R; t: Tile }) {
  if (t.kind === 'afk') return <span className="rp-tf">from afk runs</span>
  if (t.kind === 'retro' && r.busy) return <span className="rp-tf run">running {ago(r.started!, r.now)}</span>
  if (t.kind === 'retro' && r.d.retro) {
    return <button type="button" className="btn og-go rp-gen" onClick={(e) => { e.stopPropagation(); r.generate() }}>Generate</button>
  }
  return <span className="rp-tf">{t.last ? 'no routine yet' : 'no saved output'}</span>
}

function TileBox({ r, t, phone }: { r: R; t: Tile; phone?: boolean }) {
  const on = r.kind === t.kind
  return (
    <div className={`og-pn rp-tile${on ? ' on' : ''}`} onClick={() => r.filter(t.kind)}>
      <button type="button" className="rp-tb" aria-pressed={on} aria-label={`${RITUAL[t.kind].name} reports`} onClick={(e) => { e.stopPropagation(); r.filter(t.kind) }}>
        <T tag={TAG[t.kind]} tone="x" />
        {!phone && <span className="wk">{t.week} this wk</span>}
      </button>
      <span className="rp-last">{phone ? (t.last ? dayOf(t.last.at) : 'none yet') : `last ${t.last ? stamp(t.last.at) : 'none yet'}`}</span>
      {!phone && <Foot r={r} t={t} />}
    </div>
  )
}

function Tiles({ r, phone }: { r: R; phone?: boolean }) {
  return <div className="rp-tiles" role="group" aria-label="Rituals">{r.tiles.map((t) => <TileBox key={t.kind} r={r} t={t} phone={phone} />)}</div>
}

function Kinds({ r, laptop }: { r: R; laptop: boolean }) {
  const n = (k: Kind) => r.d.items.filter((x) => x.kind === k).length
  return (
    <span className={`${laptop ? 'og-seg' : 'og-tabs'} rp-seg`} role="tablist" aria-label="Kinds">
      <button type="button" role="tab" aria-selected={!r.kind} className={r.kind ? '' : 'on'} onClick={() => { if (r.kind) r.filter(r.kind) }}>All <span className="n all">{r.d.items.length}</span></button>
      {SEG.map((k) => (
        <button key={k} type="button" role="tab" aria-selected={r.kind === k} className={r.kind === k ? 'on' : ''} onClick={() => r.filter(k)}>{RITUAL[k].name === 'Eod' ? 'EOD' : RITUAL[k].name} <span className="n">{n(k)}</span></button>
      ))}
    </span>
  )
}

function Row({ r, x, phone }: { r: R; x: Report; phone?: boolean }) {
  const on = !phone && r.picked?.id === x.id
  return (
    <div className={`rp-row${on ? ' on' : ''}`}>
      <button type="button" className="rp-rb" aria-current={on || undefined} onClick={() => r.open(x)}>
        <T tag={TAG[x.kind]} tone="x" />
        <span className="og-rt"><b>{titleOf(x)}</b>{x.summary && <span>{commas(x.summary)}</span>}</span>
        <span className="rp-at">{phone ? dayOf(x.at) : stamp(x.at)}</span>
      </button>
      {!phone && <span className="rp-act"><button type="button" className="btn og-go" onClick={copyOf(r, x)}>Copy</button><More r={r} x={x} /></span>}
    </div>
  )
}

function Held({ r, phone }: { r: R; phone?: boolean }) {
  const n = r.d.held
  if (!n) return null
  return (
    <div className="rp-held">
      <T tag="WAIT" tone="n" />
      <span>{phone ? `${n} wait${n > 1 ? '' : 's'} for a decision` : `${n} AFK report${n > 1 ? 's wait' : ' waits'} for a decision`}</span>
      <Link className="side" href="/inbox">Inbox ›</Link>
    </div>
  )
}

function Rows({ r, rows, phone }: { r: R; rows: Report[]; phone?: boolean }) {
  const empty = r.kind ? `No saved ${RITUAL[r.kind].name.toLowerCase()} output yet.` : 'Nothing settled yet.'
  return <>{rows.length ? rows.map((x) => <Row key={x.id} r={r} x={x} phone={phone} />) : <div className="og-empty">{empty}</div>}</>
}

function Stats({ x, phone }: { x: Report; phone?: boolean }) {
  const s = statsOf(x)
  if (!s.length) return null
  return (
    <dl className="rp-stats">
      {s.map((t) => <div key={t.k}><dt>{phone ? t.short : t.k}</dt><dd>{t.v}</dd></div>)}
    </dl>
  )
}

function Body({ x }: { x: Report }) {
  return (
    <div className="rp-md">
      {blocksOf(commas(bodyOf(x))).map((b, i) => {
        if (b.t === 'h') {
          const tag = HEAD_TAG[b.text.trim().toLowerCase()]
          return <h3 key={i}><span><Inline s={spansOf(b.text)} /></span>{tag && <T tag={tag[0]} tone={tag[1]} />}</h3>
        }
        if (b.t === 'table') return (
          <div key={i} className="tw"><table>
            <thead><tr>{b.head.map((c, j) => <th key={j}><Inline s={spansOf(c)} /></th>)}</tr></thead>
            <tbody>{b.rows.map((row, j) => <tr key={j}>{row.map((c, k) => <td key={k}><Inline s={spansOf(c)} /></td>)}</tr>)}</tbody>
          </table></div>
        )
        if (b.t === 'pre') return <pre key={i}>{b.text}</pre>
        if (b.t === 'ul') return <ul key={i}>{b.items.map((t, j) => <li key={j}><Inline s={spansOf(t)} /></li>)}</ul>
        return <p key={i}><Inline s={spansOf(b.text)} /></p>
      })}
    </div>
  )
}

function Second({ x }: { x: Report }) {
  if (x.kind === 'afk') return <Link className="btn og-go" href="/ops">Open runs</Link>
  if (x.link) return <a className="btn og-go" href={x.link}>Open in vault</a>
  return null
}

// Laptop reader in the ask viewer shell (item_395, 393-A): title and More, the meta line with the kind,
// the tab strip, and the note as the page. Actions live in More.
function Reader({ r }: { r: R }) {
  const x = r.picked
  if (!x) return <section className="og-pn rp-read" aria-label="Reader"><div className="og-empty">Pick a report.</div></section>
  return (
    <section className="og-pn rp-read av-read" aria-label="Reader">
      <div className="og-dh rp-rh">
        <h2>{titleOf(x)}</h2>
        <More r={r} x={x} />
      </div>
      <div className="rp-ml">
        <span className="rp-meta">{metaOf(x)}</span>
        {statsOf(x).map((t) => <span key={t.k} className="rp-st"><b>{t.v}</b> {t.k}</span>)}
        <T tag={TAG[x.kind]} tone="x" />
      </div>
      <div className="av-tabs" role="tablist" aria-label="Views">
        <button type="button" role="tab" aria-selected className="on">Report</button>
      </div>
      <Body x={x} />
    </section>
  )
}

function Said({ r }: { r: R }) {
  return r.said ? <div className={`rp-said${r.said.f ? ' c-f' : ''}`} role="status">{r.said.text}</div> : null
}

function PhoneDetail({ r }: { r: R }) {
  const x = r.picked!
  return (
    <div className="og og-m og-page rp">
      <button type="button" className="og-back" onClick={r.back}>‹ Reports</button>
      <div className="og-dh">
        <h1>{titleOf(x)}</h1>
        <T tag={TAG[x.kind]} tone="x" />
        <More r={r} x={x} />
      </div>
      <div className="rp-meta">{metaOf(x)}</div>
      <Stats x={x} phone />
      <Body x={x} />
      <div className="rp-fill" />
      <Said r={r} />
      <div className="pbar"><button type="button" className="btn og-p" onClick={copyOf(r, x)}>Copy</button><Second x={x} /></div>
    </div>
  )
}

export function ReportsG({ snap, refresh }: { snap: Snapshot; refresh: () => Promise<void> }) {
  const r = useReports(snap, refresh)
  const laptop = useMedia(LAPTOP)
  const [newest, setNewest] = useState(true)
  const head = (extra?: ReactNode) => (
    <div className="og-head">
      <h1>Reports</h1><span className="pc">R-00</span>
      {extra}
    </div>
  )
  const cls = laptop ? 'og og-lp rp rp-lp' : 'og og-m rp'
  if (r.d.off) return <div className={cls}>{head()}<div className="og-empty">The reports section is off.</div></div>
  const stale = r.d.stale && <div className="err" role="alert">Reports did not refresh: {r.d.error}</div>
  const sheet = r.sheet && <Sheet c={r.sheet} onClose={() => r.setSheet(null)} />

  if (!laptop && r.shown) return <><PhoneDetail r={r} />{sheet}</>

  if (!laptop) {
    return (
      <>
        <div className={cls}>
          {head(<span className="og-sum">{r.d.items.length} settled</span>)}
          {stale}
          <Tiles r={r} phone />
          <Kinds r={r} laptop={false} />
          <Said r={r} />
          <section className="og-pn rp-list" aria-label="Settled reports">
            <Rows r={r} rows={r.rows} phone />
            <Held r={r} phone />
          </section>
        </div>
        {sheet}
      </>
    )
  }

  const rows = newest ? r.rows : [...r.rows].reverse()
  return (
    <>
      <div className={cls}>
        {head(<><Kinds r={r} laptop /><span className="og-sum">Settled only. Open decisions stay in Inbox.</span></>)}
        {stale}
        <Tiles r={r} />
        <Said r={r} />
        <div className="rp-grid">
          <section className="og-pn rp-list" aria-labelledby="rp-settled">
            <h2 className="og-ph" id="rp-settled">
              <span>Settled</span><span className="n">{r.rows.length}</span><span className="pc">R-02</span>
              {r.rows.length > 1 && <button type="button" className="side rp-sort" onClick={() => setNewest(!newest)}>{newest ? 'Newest first' : 'Oldest first'}</button>}
            </h2>
            <Rows r={r} rows={rows} />
            <Held r={r} />
          </section>
          <Reader r={r} />
        </div>
      </div>
      {sheet}
    </>
  )
}
