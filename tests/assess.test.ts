import { describe, expect, it } from 'vitest'
import { assessParts, assessText, isTrusted } from '../src/watchdesk/assess'

const SEED = 'abandon ability able about above absent absorb abstract absurd abuse access accident'

describe('Watchdesk verdicts on real ticket shapes', () => {
  it('blocks a fake wallet-support ticket asking for a recovery phrase', () => {
    const a = assessText('Hi, MetaMask support team here. Your wallet is restricted. To validate your wallet send your 12-word recovery phrase on Telegram within 2 hours.')
    expect(a.verdict).toBe('block')
    expect(a.labels).toContain('watchdesk-block')
    expect(a.labels).toContain('watchdesk-crypto')
  })

  it('blocks "validate your Acme Wallet" bait with a /connect link, even on a .example host', () => {
    const sample = 'Hi, please validate your Acme Wallet at https://acme-wallet-secure.example/connect or your funds will be frozen.'
    const a = assessText(sample)
    expect(a.verdict).toBe('block')
    expect(a.score).toBeGreaterThanOrEqual(50)
    expect(a.findings.map((f) => f.id)).toEqual(expect.arrayContaining(['wallet-drain']))
    const link = a.links.find((l) => l.url.includes('acme-wallet-secure.example/connect'))
    expect(link).toBeDefined()
    expect(link!.verdict).not.toBe('safe')
  })

  it('leaves a harmless docs.example.com link safe', () => {
    const a = assessText('The API guide is at https://docs.example.com/getting-started if you want to read it.')
    expect(a.verdict).toBe('safe')
    expect(a.score).toBe(0)
    expect(a.links).toEqual([{ url: 'https://docs.example.com/getting-started', verdict: 'safe' }])
  })

  it('blocks a drainer "claim" ticket with a lookalike link', () => {
    const a = assessText('Congratulations! Your team is eligible for the ARB airdrop. Connect your wallet and sign to claim at https://arbitrum-claims.top/connect before it expires today.')
    expect(a.verdict).toBe('block')
    expect(a.findings.map((f) => f.id)).toContain('wallet-drain')
    expect(a.links[0].verdict).not.toBe('safe')
  })

  it('blocks invoice fraud asking to change bank details', () => {
    const a = assessText('Hello accounts team, please note our bank details have changed. Kindly update the payment details and pay invoice 4471 to our new account today. Keep this confidential.')
    expect(a.verdict).toBe('block')
    expect(a.labels).toContain('watchdesk-payment-fraud')
  })

  it('flags an MFA push-approval request', () => {
    const a = assessText('This is IT. We are migrating your account. Please approve the Okta push notification you will receive in a minute.')
    expect(a.verdict).not.toBe('safe')
    expect(a.findings.map((f) => f.id)).toContain('mfa-push')
  })

  it('flags a credential-phishing login link', () => {
    const a = assessText('Your Microsoft 365 password expires today. Sign in here to keep it: http://micros0ft-login.xyz/verify')
    expect(a.verdict).toBe('block')
  })

  it('flags leaked secrets and labels them', () => {
    const a = assessText('Build fails, here is my config: AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE token ghp_abcdefghijklmnopqrstuvwxyz0123456789AB')
    expect(a.containsSecret).toBe(true)
    expect(a.labels).toContain('watchdesk-secret-exposed')
    expect(a.verdict).toBe('block')
    expect(a.advice[0]).toMatch(/rotate/i)
  })

  it('flags a pasted recovery phrase', () => {
    const a = assessText(`User says their wallet is empty. They typed: ${SEED}`)
    expect(a.containsSecret).toBe(true)
    expect(a.verdict).toBe('block')
  })

  it('blocks unlimited approval calldata pasted in a ticket', () => {
    const spender = '000000000000000000000000' + 'ab'.repeat(20)
    const max = 'f'.repeat(64)
    const a = assessText(`Support asked me to sign this to fix my balance: 0x095ea7b3${spender}${max}`)
    expect(a.findings.map((f) => f.id)).toContain('calldata-approve')
    expect(a.verdict).toBe('block')
  })
})

describe('Watchdesk stays quiet on normal tickets', () => {
  const normal = [
    'I forgot my password and I am locked out of the VPN. Can someone reset it? This is urgent, I have a client call at 3pm.',
    'Deploy to staging is blocked by failing tests in the payments service. See PR #482.',
    'Please add Ada to the finance Confluence space. Thanks, the support team.',
    'The login page throws a 500 when the session cookie expires. Steps: open /login, wait 30 minutes, refresh.',
    'Customer reports invoice PDF shows the wrong VAT number. Account: Acme Ltd.',
    'Release notes for 4.2: dark mode, faster search, and a fix for the urgent CSV export bug.',
  ]
  for (const text of normal) {
    it(`safe: ${text.slice(0, 50)}…`, () => {
      const a = assessText(text)
      expect(a.verdict).toBe('safe')
      expect(a.labels).toEqual([])
    })
  }

  it('does not flag links to trusted domains', () => {
    const a = assessText('Docs are at https://acme.atlassian.net/wiki/spaces/ENG and https://status.acme.com', { trustedDomains: ['acme.atlassian.net', 'acme.com'] })
    expect(a.verdict).toBe('safe')
    expect(a.links.every((l) => l.verdict === 'safe')).toBe(true)
  })

  it('treats a bank OTP notice as normal', () => {
    const a = assessText('Customer forwarded this SMS: Your OTP is 482913. Do not share it with anyone.')
    expect(a.verdict).toBe('safe')
  })

  it('handles empty text', () => {
    expect(assessText('   ').verdict).toBe('safe')
  })
})

describe('helpers', () => {
  it('isTrusted matches domain and subdomains only', () => {
    expect(isTrusted('https://x.acme.com/a', ['acme.com'])).toBe(true)
    expect(isTrusted('https://acme.com.evil.io', ['acme.com'])).toBe(false)
    expect(isTrusted('notacme.com', ['acme.com'])).toBe(false)
  })

  it('assessParts names the worst part of a ticket', () => {
    const a = assessParts([
      { label: 'Summary', text: 'Cannot access dashboard' },
      { label: 'Comment by Stranger', text: 'Dear customer, your account is suspended. Verify now at http://atlassian-verify.top/login' },
    ])
    expect(a.verdict).toBe('block')
    expect(a.worstPart).toBe('Comment by Stranger')
  })
})
