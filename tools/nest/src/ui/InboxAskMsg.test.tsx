import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ButlerMsg } from '../data/butler'
import { fixtureSource } from '../data/fixtures'
import type { GateQuestion, InboxItem } from '../data/types'
import { DataContext } from '../data/useData'
import { askDone, InboxAskMsg } from './FrontDesk'

// A chat ask card follows the ask's state, not the chat line (item_468).
const q = (state: GateQuestion['state'], answer?: GateQuestion['answer']): GateQuestion => ({
  id: 'x', text: 'Which layout?', blocking: true, choices: [{ id: '1', label: 'Stacked' }, { id: '2', label: 'Rail' }], state, answer,
})
const msg: ButlerMsg = { seq: 1, ts: '2026-12-15T16:00:00Z', role: 'ask', text: '', ask: { id: '20261215-155330-af4543', question: 'Which layout?', big: true } } as ButlerMsg
const row = (state: InboxItem['state']) => ({ id: `ask/${msg.ask!.id}`, state }) as InboxItem
const html = (inbox: InboxItem[]) => renderToStaticMarkup(<DataContext.Provider value={fixtureSource()}><InboxAskMsg m={msg} inbox={inbox} /></DataContext.Provider>)

describe('chat ask card state (item_468)', () => {
  it('an answered ask says what was picked', () => {
    expect(askDone(q('answered', { picks: ['2'] }))).toEqual({ state: 'answered', text: 'Answered: Rail' })
    expect(askDone(q('answered', { picks: [], other: 'none of these' })).text).toBe('Answered: none of these')
  })
  it('a dropped ask is cancelled, an open or unknown ask stays as announced', () => {
    expect(askDone(q('dropped')).text).toBe('Cancelled.')
    expect(askDone(q('open')).state).toBe('')
    expect(askDone(undefined).state).toBe('')
  })
  it('a big ask keeps the Inbox link only while open', () => {
    expect(html([row('open')])).toContain('Open inbox')
    const h = html([row('answered')])
    expect(h).not.toContain('Open inbox')
    expect(h).toContain('This ask is answered.')
  })
})
