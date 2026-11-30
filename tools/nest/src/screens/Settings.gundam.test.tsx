import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fixtureSettings } from '../data/fixtures'
import { togglePage, type NestKnown } from '../data/settings'
import { settingsControl, type SettingsControl, type SettingsView } from '../data/useSettings'
import { SettingsPage, type PaneKey } from './Settings'

vi.mock('../ui/theme', async (orig) => ({ ...(await orig<object>()), useTheme: () => 'gundam' }))
afterEach(() => { vi.unstubAllGlobals() })

const known: NestKnown = { themes: ['modern', 'cyber', 'gundam'], heroes: ['holotable', 'none'], pages: ['home', 'desk', 'ops', 'inbox', 'mrs', 'agenda', 'reports'] }

async function ready(): Promise<[() => SettingsView, SettingsControl]> {
  let v: SettingsView = { status: 'loading', saving: false }
  const ctl = settingsControl(fixtureSettings(new Date('2026-11-25T10:00:00Z'), known, { theme: 'gundam' }), (n) => (v = n))
  await ctl.load()
  return [() => v, ctl]
}
const render = (v: SettingsView, ctl: SettingsControl, pane: PaneKey | null, laptop: boolean) => {
  vi.stubGlobal('location', { search: '', pathname: '/settings' })
  return renderToStaticMarkup(<SettingsPage v={v} ctl={ctl} pane={pane} laptop={laptop} />)
}

describe('Settings in gundam (item_304, design-system/settings)', () => {
  it('draws the laptop panes plate and the Look pane with three theme plates', async () => {
    const [v, ctl] = await ready()
    const h = render(v(), ctl, 'look', true)
    expect(h).toContain('class="og og-lp st st-lp"')
    expect(h).toContain('S-00')
    expect(h).toContain('S-02')
    for (const c of ['LOOK', 'PAGE', 'MODS', 'GEN']) expect(h).toContain(`>${c}<`)
    for (const c of ['MOD', 'CYB', 'GND']) expect(h).toContain(`>${c}<`)
    expect(h).toContain('data-k="gundam"')
    expect(h).toContain('Ivory plates, blue and red trim')
    expect(h).toContain('Nothing to save. Theme and mode preview live.')
  })

  it('lists pages with a fixed Home, arrows and On/Off, and counts unsaved changes', async () => {
    const [v, ctl] = await ready()
    ctl.edit((d) => togglePage(d, 'reports'))
    const h = render(v(), ctl, 'pages', true)
    expect(h).toContain('FIXED')
    expect(h).toContain('Drag or use the arrows. Home stays first.')
    expect(h).toContain('Settled ritual outputs')
    expect(h).toContain('class="st-pg off" data-page="reports"')
    expect(h).toContain('>Discard<')
    expect(h).toContain('1 unsaved change')
  })

  it('shows the pane list on the phone and a back link inside a pane', async () => {
    const [v, ctl] = await ready()
    const list = render(v(), ctl, null, false)
    expect(list).toContain('class="og og-m st"')
    expect(list).toContain('st-chev')
    const pane = render(v(), ctl, 'modules', false)
    expect(pane).toContain('og-back')
    expect(pane).toContain('LATER')
  })
})
