import { describe, expect, it } from 'vitest'
import { extractLinks, scanMessage, detectSecrets, redactSecrets } from '../src/engine'

const SEED = 'abandon ability able about above absent absorb abstract absurd abuse access accident'

describe('extractLinks', () => {
  it('finds schemed, www and bare links but not emails', () => {
    const links = extractLinks('Go to https://a.com/x, www.b.io or c-d.xyz/claim. Mail me at bob@gmail.com.')
    expect(links).toEqual(['https://a.com/x', 'www.b.io', 'c-d.xyz/claim'])
  })
})

describe('scanMessage', () => {
  it('flags a classic bank phishing SMS', () => {
    const r = scanMessage('Dear customer, your GTBank account has been suspended. Verify within 24 hours at http://gtbank-verify.top/login or it will be closed.')
    const ids = r.findings.map((f) => f.id)
    expect(ids).toEqual(expect.arrayContaining(['urgency', 'impersonation']))
    expect(ids.some((i) => i.startsWith('link:'))).toBe(true)
    expect(r.verdict).toBe('danger')
  })
  it('flags seed phrase requests and fake support', () => {
    const r = scanMessage('Hi, MetaMask support team here. To validate your wallet please send your 12-word recovery phrase on Telegram.')
    const ids = r.findings.map((f) => f.id)
    expect(ids).toEqual(expect.arrayContaining(['seed-request', 'fake-support']))
    expect(r.verdict).toBe('danger')
  })
  it('flags OTP requests', () => {
    const r = scanMessage('Hello, I sent you a code by mistake, please send me the 6-digit code.')
    expect(r.findings.map((f) => f.id)).toContain('otp-request')
  })
  it('flags prize + payment', () => {
    const r = scanMessage('Congratulations! You have won $5,000. Pay the processing fee with a gift card to claim your prize.')
    const ids = r.findings.map((f) => f.id)
    expect(ids).toEqual(expect.arrayContaining(['prize', 'payment']))
    expect(r.verdict).toBe('danger')
  })
  it('detects a pasted seed phrase', () => {
    expect(scanMessage(SEED).findings.map((f) => f.id)).toContain('contains-seed')
  })
  it('leaves normal messages alone', () => {
    const r = scanMessage('Hey, are we still on for lunch tomorrow at 1? I booked the place on https://www.opentable.com')
    expect(r.verdict).toBe('safe')
  })
})

describe('seed detection', () => {
  it('detects 12 and 24 words, numbered lists, and private keys', () => {
    expect(detectSecrets(SEED).looksLikeSeed).toBe(true)
    expect(detectSecrets(SEED.split(' ').map((w, i) => `${i + 1}. ${w}`).join('\n')).looksLikeSeed).toBe(true)
    expect(detectSecrets('0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318').looksLikePrivateKey).toBe(true)
  })
  it('does not trigger on ordinary sentences', () => {
    expect(detectSecrets('I want to buy some coffee and a cake later today with my friend at the shop').looksLikeSeed).toBe(false)
  })
  it('redacts secrets before storage', () => {
    expect(redactSecrets(SEED)).toMatch(/hidden/)
  })
})

describe('bank lookalike links inside messages', () => {
  it('explains the impersonating link first', () => {
    const r = scanMessage('Verify now at http://gtbank-verify.top/login')
    const link = r.findings.find((f) => f.id.startsWith('link:'))!
    expect(link.detail).toMatch(/GTBank/)
    expect(link.severity).toBe('high')
  })
})
