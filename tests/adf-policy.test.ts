import { describe, expect, it } from 'vitest'
import { adfToText, buildVerdictNote } from '../src/watchdesk/adf'
import { DEFAULT_POLICY, isOnWatch, normalizePolicy, shouldAct } from '../src/watchdesk/policy'

describe('adfToText', () => {
  it('flattens paragraphs and keeps hidden link targets', () => {
    const doc = {
      type: 'doc', version: 1, content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Please ' }, { type: 'text', text: 'click here', marks: [{ type: 'link', attrs: { href: 'http://evil-login.top' } }] }] },
        { type: 'paragraph', content: [{ type: 'inlineCard', attrs: { url: 'https://bit.ly/x' } }] },
      ],
    }
    const t = adfToText(doc)
    expect(t).toContain('click here (http://evil-login.top)')
    expect(t).toContain('https://bit.ly/x')
  })
  it('accepts strings and null', () => {
    expect(adfToText('plain')).toBe('plain')
    expect(adfToText(null)).toBe('')
  })
})

describe('buildVerdictNote', () => {
  it('builds an ADF panel with verdict, reasons and the human-in-the-loop line', () => {
    const note = buildVerdictNote({ verdict: 'block', headline: 'Block: scam.', reasons: ['Asks for your recovery phrase'], advice: ['Do not reply'], score: 100 }, 'away')
    const text = adfToText(note)
    expect(note.content?.[0].attrs?.panelType).toBe('error')
    expect(text).toMatch(/^Watchdesk BLOCK/)
    expect(text).toContain('recovery phrase')
    expect(text).toMatch(/never deletes tickets/)
  })
})

describe('policy', () => {
  it('normalizes domains and drops junk', () => {
    const p = normalizePolicy({ trustedDomains: ['https://Acme.com/path', 'not a domain', 'acme.com'] })
    expect(p.trustedDomains).toEqual(['acme.com'])
  })
  it('away mode and quiet hours', () => {
    expect(isOnWatch({ ...DEFAULT_POLICY, awayMode: true })).toBe(true)
    const q = { ...DEFAULT_POLICY, awayMode: false, quietHours: { start: 22, end: 7, utcOffsetMinutes: 60 } }
    expect(isOnWatch(q, new Date('2026-12-07T23:30:00Z'))).toBe(true) // 00:30 Lagos
    expect(isOnWatch(q, new Date('2026-12-07T11:00:00Z'))).toBe(false) // 12:00 Lagos
  })
  it('shouldAct respects actOn', () => {
    expect(shouldAct('warn', { ...DEFAULT_POLICY, actOn: 'block' })).toBe(false)
    expect(shouldAct('block', { ...DEFAULT_POLICY, actOn: 'block' })).toBe(true)
    expect(shouldAct('safe', DEFAULT_POLICY)).toBe(false)
  })
})
