import { describe, expect, it } from 'vitest'
import { initials, linkParts, parseMail } from './mailText'

const outlook = [
  'Bonjour Alain,', 'Merci pour votre retour.', '', 'Emanuela', '', '',
  '________________________________',
  'Von: Emanuela M <e@x.de>', 'Gesendet: Dienstag, 10. November 2026 15:41', 'An: Owner <o@x.fr>', 'Betreff: AW: Questions', '',
  'Bonjour à tous,', '  *', 'Trips : gratuit', '  *', 'HD Tracking : 1€', '',
  '________________________________',
  'From: Owner <o@x.fr>', 'Sent: 14 October 2026 15:14', 'Subject: Questions', '', 'Hello', '> old line', '> older',
].join('\n')

describe('parseMail (item_224)', () => {
  it('keeps the new text and folds the Outlook history into parts', () => {
    const m = parseMail(outlook)
    expect(m.blocks).toEqual([{ kind: 'p', text: 'Bonjour Alain,' }, { kind: 'p', text: 'Merci pour votre retour.' }, { kind: 'p', text: 'Emanuela' }])
    expect(m.history.map((h) => [h.from, h.at])).toEqual([['Emanuela M', 'Dienstag, 10. November 2026 15:41'], ['Owner', '14 October 2026 15:14']])
  })
  it('turns Outlook lone-star bullets into list items and > lines into a quote', () => {
    const m = parseMail(outlook)
    expect(m.history[0].blocks).toEqual([{ kind: 'p', text: 'Bonjour à tous,' }, { kind: 'li', text: 'Trips : gratuit' }, { kind: 'li', text: 'HD Tracking : 1€' }])
    expect(m.history[1].blocks).toEqual([{ kind: 'p', text: 'Hello' }, { kind: 'q', text: 'old line\nolder' }])
  })
  it('leaves a rule that is not a history header in the text', () => {
    const m = parseMail('Hi\n____________\nsignature')
    expect(m.history).toEqual([])
    expect(m.blocks.length).toBe(3)
  })
  it('makes initials and links', () => {
    expect(initials('Emanuela Minniti')).toBe('EM')
    expect(initials('Legal')).toBe('L')
    expect(linkParts('voir https://a.b/c?h=1. merci')).toEqual([{ text: 'voir ' }, { text: 'https://a.b/c?h=1', href: 'https://a.b/c?h=1' }, { text: '. merci' }])
  })
})
