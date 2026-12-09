import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { errorLines, HOME, movePage, pendingCount, togglePage } from '../data/settings'
import type { SettingsControl, SettingsView } from '../data/useSettings'
import { Link } from '../router'
import { MODES } from '../ui/theme'
import { motionChoice } from '../motion/system'
import { barText, href, motionHint, motionKey, MOTION_KEYS, pickMotion, LATER, MODE_HINTS, PAGE_HINTS, pageLabel, paneDirty, PANES, title, type PaneKey } from './Settings'

// Settings in the gundam theme (item_304, design-system/settings): a Panes plate and the pane
// inline beside it on laptop, the pane list then the pane as a page on phone.

type P = { v: SettingsView; ctl: SettingsControl }

const CODE: Record<PaneKey, string> = { look: 'LOOK', pages: 'PAGE', modules: 'MODS', general: 'GEN' }
const PC: Record<PaneKey, string> = { look: 'S-02', pages: 'S-03', modules: 'S-04', general: 'S-05' }
const SUB: Record<PaneKey, string> = {
  look: 'Theme, mode and hero', pages: 'Visible pages and order', modules: 'Bricks that run on this hub', general: 'Language, time zone, refresh',
}
const SIDE: Record<PaneKey, string> = { ...SUB, pages: 'Which pages show, in what order' }
const THEMES: Record<string, { c: string; h: string }> = {
  modern: { c: 'MOD', h: 'Soft purple on dark' },
  cyber: { c: 'CYB', h: 'Neon green and pink on black' },
  gundam: { c: 'GND', h: 'Ivory plates, blue and red trim' },
}
// Read at render time: Settings.tsx imports this file, so its consts are not ready at module load.
const PAGE_SUB: Record<string, string> = { agenda: 'Calendar of the week', reports: 'Settled ritual outputs' }
const pageSub = (k: string) => PAGE_SUB[k] ?? PAGE_HINTS[k] ?? 'Page from a brick'
const two = (n: number) => String(n).padStart(2, '0')

const T = ({ tag, tone, cls = '' }: { tag: string; tone?: string; cls?: string }) => <span className={`og-tag ${cls}`} data-tone={tone}>{tag}</span>

function Seg<K extends string>({ label, keys, on, pick, name = title }: { label: string; keys: readonly K[]; on: K; pick: (k: K) => void; name?: (k: K) => string }) {
  return (
    <span className="og-seg st-seg" role="group" aria-label={label}>
      {keys.map((k) => (
        <button key={k} type="button" className={k === on ? 'on' : ''} aria-pressed={k === on} onClick={() => pick(k)}>{name(k)}</button>
      ))}
    </span>
  )
}

function Row({ label, sub, chg, children }: { label: string; sub: string; chg?: boolean; children: ReactNode }) {
  return (
    <div className={`st-r${chg ? ' chg' : ''}`}>
      <div className="og-rt st-lab"><b>{label}</b><span>{sub}</span></div>
      {children}
    </div>
  )
}

function Look({ v, ctl, phone }: P & { phone?: boolean }) {
  const known = v.settings!.known
  const d = v.draft!
  const b = v.base!
  return (
    <>
      <div className="st-sl">THEME</div>
      <div className="st-themes">
        {known.themes.map((t) => (
          <button key={t} type="button" className={`og-pn st-th${d.theme === t ? ' on' : ''}`} aria-pressed={d.theme === t}
            onClick={() => ctl.edit((x) => ({ ...x, theme: t }))}>
            <span className="st-tn"><span className="c">{THEMES[t]?.c ?? t.slice(0, 3).toUpperCase()}</span><b>{title(t)}</b>{d.theme === t && <T tag="ON" tone="d" />}</span>
            {!phone && <span className="st-pv" data-k={t} aria-hidden="true"><i /><span><i /><i /><i /></span></span>}
            <span className="st-th-h">{THEMES[t]?.h ?? 'Theme from a brick'}</span>
          </button>
        ))}
      </div>
      <div className="st-sl">DISPLAY</div>
      <div className="st-rows">
        <Row label="Mode" sub={MODE_HINTS[d.mode]} chg={d.mode !== b.mode}>
          <Seg label="Mode" keys={MODES} on={d.mode} pick={(m) => ctl.edit((x) => ({ ...x, mode: m }))} />
        </Row>
        <Row label="Hero" sub="What sits at the top of Home" chg={d.hero !== b.hero}>
          <Seg label="Hero" keys={known.heroes} on={d.hero} pick={(h) => ctl.edit((x) => ({ ...x, hero: h }))} />
        </Row>
        {motionChoice() && (
          <Row label="Motion" sub={motionHint(motionKey())}>
            <Seg label="Motion" keys={MOTION_KEYS} on={motionKey()} pick={pickMotion} />
          </Row>
        )}
      </div>
    </>
  )
}

function Pages({ v, ctl }: P) {
  const d = v.draft!
  const list = useRef<HTMLDivElement>(null)
  const drag = useRef<string | null>(null)
  // Pointer drag on the handle (mouse and touch): the row under the pointer takes the page's place.
  const down = (key: string) => (e: PointerEvent<HTMLButtonElement>) => {
    drag.current = key
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const key = drag.current
    if (!key) return
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-page]') ?? [])]
    const at = rows.findIndex((r) => { const x = r.getBoundingClientRect(); return e.clientY >= x.top && e.clientY < x.bottom })
    if (at >= 0 && rows[at].dataset.page !== key) ctl.edit((x) => movePage(x, key, at))
  }
  const up = () => { drag.current = null }
  const keys = (key: string, i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : null
    if (to === null) return
    e.preventDefault()
    ctl.edit((x) => movePage(x, key, to))
  }
  const last = d.pages.length - 1
  return (
    <>
      <div className="st-sl">ORDER AND VISIBILITY</div>
      <div className="st-rows st-pages" ref={list}>
        {d.pages.map((p, i) => {
          const home = p.key === HOME
          const label = pageLabel(p.key)
          return (
            <div key={p.key} className={`st-pg${p.on ? '' : ' off'}`} data-page={p.key}>
              {home ? <span className="st-hdl" aria-hidden="true" /> : (
                <button type="button" className="st-hdl" aria-label={`Move ${label}, arrow keys or drag`}
                  onPointerDown={down(p.key)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys(p.key, i)}>⋮⋮</button>
              )}
              <span className="st-num">{two(i + 1)}</span>
              <div className="og-rt st-lab"><b>{label}</b><span>{pageSub(p.key)}</span></div>
              {home ? <T tag="FIXED" cls="st-fixed" /> : (
                <span className="st-ctl">
                  <button type="button" className="st-ar" aria-label={`Move ${label} up`} disabled={i <= 1} onClick={() => ctl.edit((x) => movePage(x, p.key, i - 1))}>↑</button>
                  <button type="button" className="st-ar" aria-label={`Move ${label} down`} disabled={i >= last} onClick={() => ctl.edit((x) => movePage(x, p.key, i + 1))}>↓</button>
                  <Seg label={`Show ${label}`} keys={['on', 'off'] as const} on={p.on ? 'on' : 'off'}
                    pick={(k) => { if ((k === 'on') !== p.on) ctl.edit((x) => togglePage(x, p.key)) }} />
                </span>
              )}
            </div>
          )
        })}
      </div>
      <p className="st-note">Drag or use the arrows. Home stays first.</p>
    </>
  )
}

function Later({ pane }: { pane: 'modules' | 'general' }) {
  return (
    <>
      <div className="st-sl">Lands here later</div>
      <div className="st-rows">
        {LATER[pane].map(([l, h]) => <Row key={l} label={l} sub={h}><T tag="LATER" tone="n" /></Row>)}
      </div>
      <p className="st-note">{pane === 'modules' ? 'crow.yaml modules stays the place to switch bricks until then.' : 'crow.yaml stays the place for these until then.'}</p>
    </>
  )
}

function Body({ pane, v, ctl, phone }: P & { pane: PaneKey; phone?: boolean }) {
  if (pane === 'modules' || pane === 'general') return <Later pane={pane} />
  if (v.status === 'off') return <p className="og-empty">Settings need the core API. Fixtures and the static build have none.</p>
  if (v.status === 'loading') return <p className="og-empty">Loading crow.yaml…</p>
  if (v.status === 'error') return <p className="err" role="alert">Could not read the settings: {v.error}</p>
  return pane === 'look' ? <Look v={v} ctl={ctl} phone={phone} /> : <Pages v={v} ctl={ctl} />
}

function Errs({ v }: { v: SettingsView }) {
  const lines = errorLines(v.settings?.errors ?? [])
  if (!lines.length) return null
  return (
    <div className="err st-errs" role="alert">
      <b>crow.yaml has values Nest cannot use</b>
      {lines.map((l) => <span key={l}>{l}</span>)}
    </div>
  )
}

// The save line: what is pending or what the last save did, then Discard and Save.
export function footText(v: SettingsView): { text: string; pending: boolean } {
  const t = barText(v)
  const n = v.base && v.draft ? pendingCount(v.base, v.draft) : 0
  if (!t) return { text: 'Nothing to save. Theme and mode preview live.', pending: false }
  const pending = t.tone === 'pending' || (t.tone === 'failed' && !!v.saveError)
  if (pending) return { text: `${n} unsaved change${n === 1 ? '' : 's'}. ${t.hint}.`, pending }
  return { text: `${t.n}. ${t.hint}.`, pending }
}

function Foot({ v, ctl, phone }: P & { phone?: boolean }) {
  if (v.status !== 'ready') return null
  const { text, pending } = footText(v)
  const t = barText(v)
  const log = !pending && v.build?.state === 'failed' ? v.build.log : []
  const reload = t?.n === 'New build ready'
  const failed = t?.tone === 'failed'
  const buttons = pending ? <>
    <button type="button" className="btn og-go" onClick={ctl.discard} disabled={v.saving}>Discard</button>
    <button type="button" className="btn og-p" onClick={() => void ctl.save()} disabled={v.saving}>{v.saving ? 'Saving…' : 'Save'}</button>
  </> : reload ? <button type="button" className="btn og-p" onClick={() => location.reload()}>Reload</button>
    : !phone && <button type="button" className="btn og-go st-idle" disabled>Save</button>
  return (
    <div className={`st-foot${failed ? ' failed' : ''}`} role={failed ? 'alert' : 'status'}>
      <span className="st-ft">{text}</span>
      {phone ? (pending || reload) && <div className="pbar">{buttons}</div> : <span className="st-btns">{buttons}</span>}
      {log.length > 0 && <pre className="st-log">{log.slice(-12).join('\n')}</pre>}
    </div>
  )
}

function PaneRows({ v, cur, phone }: { v: SettingsView; cur?: PaneKey; phone?: boolean }) {
  const dirty = (p: PaneKey) => !!v.base && !!v.draft && paneDirty(v.base, v.draft, p)
  return (
    <>
      {PANES.map((p) => (
        <Link key={p.key} href={href(p.key)} className="st-pr" aria-current={p.key === cur ? 'page' : undefined}>
          <T tag={CODE[p.key]} cls="st-code" />
          <span className="og-rt"><b>{p.label}</b><span>{SUB[p.key]}</span></span>
          {dirty(p.key) && <T tag="EDIT" tone="w" />}
          {phone && <span className="st-chev" aria-hidden="true">›</span>}
        </Link>
      ))}
    </>
  )
}

export function SettingsG({ v, ctl, pane, laptop }: P & { pane: PaneKey | null; laptop: boolean }) {
  if (laptop) {
    const cur = pane ?? 'look'
    const p = PANES.find((x) => x.key === cur)!
    return (
      <div className="og og-lp st st-lp">
        <div className="og-head"><h1>Settings</h1><span className="pc">S-00</span><span className="og-sum">Changes apply after Save</span></div>
        <Errs v={v} />
        <div className="st-grid">
          <nav className="og-pn st-panes" aria-labelledby="st-pn">
            <h2 className="og-ph" id="st-pn"><span>Panes</span><span className="n">{PANES.length}</span><span className="pc">S-01</span></h2>
            <PaneRows v={v} cur={cur} />
          </nav>
          <section className="og-pn st-pane" aria-labelledby="st-cur">
            <h2 className="og-ph" id="st-cur"><span>{p.label}</span><span className="pc">{PC[cur]}</span><span className="side">{SIDE[cur]}</span></h2>
            <div className="st-body"><Body pane={cur} v={v} ctl={ctl} /></div>
            <Foot v={v} ctl={ctl} />
          </section>
        </div>
      </div>
    )
  }
  if (!pane) {
    const t = barText(v)
    return (
      <div className="og og-m st">
        <div className="og-head"><h1>Settings</h1><span className="pc">S-00</span>{t && <span className="og-sum">{t.n.toLowerCase()}</span>}</div>
        <Errs v={v} />
        <nav className="og-pn st-panes" aria-label="Settings panes"><PaneRows v={v} phone /></nav>
        <p className="st-note">Changes apply after Save.</p>
      </div>
    )
  }
  return (
    <div className="og og-m og-page st">
      <Link href="/settings" className="og-back">‹ Settings</Link>
      <div className="og-head"><h1>{PANES.find((x) => x.key === pane)!.label}</h1><span className="pc">{PC[pane]}</span></div>
      <Errs v={v} />
      <Body pane={pane} v={v} ctl={ctl} phone />
      <div className="st-fill" />
      <Foot v={v} ctl={ctl} phone />
    </div>
  )
}
