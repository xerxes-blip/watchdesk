import { describe, expect, it } from 'vitest'
import { checkLink, splitHost } from '../src/engine'
import { levenshtein, punycodeDecode, unicodeSkeleton } from '../src/engine/util'

const ids = (url: string) => checkLink(url).findings.map((f) => f.id)

describe('utils', () => {
  it('levenshtein', () => {
    expect(levenshtein('paypal', 'paypall')).toBe(1)
    expect(levenshtein('metamask', 'metamsk')).toBe(1)
    expect(levenshtein('abc', 'abc')).toBe(0)
  })
  it('decodes punycode', () => {
    expect(punycodeDecode('pypal-4ve')).toBe('pаypal') // Cyrillic а
    expect(unicodeSkeleton('pаypal')).toBe('paypal')
  })
  it('finds registrable domain incl. multi-part suffixes', () => {
    expect(splitHost('login.secure.paypal.com').registrable).toBe('paypal.com')
    expect(splitHost('www.gtbank.com.ng').registrable).toBe('gtbank.com.ng')
    expect(splitHost('evil.github.io').label).toBe('evil')
  })
})

describe('checkLink', () => {
  it('official domains are safe', () => {
    for (const u of ['https://www.paypal.com/signin', 'https://metamask.io', 'https://app.uniswap.org/swap', 'https://x.com/Xerxes_sama', 'opensea.io']) {
      const r = checkLink(u)
      expect(r.verdict, u).toBe('safe')
    }
  })
  it('flags typosquats of popular brands', () => {
    for (const u of ['https://paypa1.com/login', 'https://metamsk.io', 'https://coinbsae.com', 'https://uniswapp.org', 'https://g00gle.com', 'https://rnetamask.io']) {
      const r = checkLink(u)
      expect(r.findings.map((f) => f.id), u).toContain('lookalike')
      expect(r.verdict, u).toBe('danger')
    }
  })
  it('flags punycode homoglyph domains', () => {
    const r = checkLink('https://xn--pypal-4ve.com/')
    expect(r.findings.map((f) => f.id)).toEqual(expect.arrayContaining(['punycode', 'lookalike']))
    expect(r.verdict).toBe('danger')
    expect(r.summary).toMatch(/PayPal/)
  })
  it('flags brand stuffed into other domains', () => {
    expect(ids('https://metamask-wallet-support.com')).toContain('lookalike')
    expect(ids('https://paypal.com.account-verify.ru/login')).toContain('lookalike')
    expect(checkLink('https://x.com.verify-badge.site').findings.map((f) => f.id)).toContain('lookalike')
  })
  it('flags IP hosts, http, @, shorteners, subdomains', () => {
    expect(ids('http://192.168.4.20/bank')).toEqual(expect.arrayContaining(['ip-host', 'no-https']))
    expect(ids('https://www.google.com@evil.example/x')).toContain('at-sign')
    expect(ids('https://bit.ly/3abcd')).toContain('shortener')
    expect(ids('https://a.b.c.d.example.com')).toContain('many-subdomains')
  })
  it('flags suspicious TLDs and drainer words', () => {
    expect(ids('https://free-stuff.tk')).toContain('tld-high')
    const r = checkLink('https://mantle-airdrop.xyz/claim?connect-wallet=1')
    expect(r.findings.map((f) => f.id)).toEqual(expect.arrayContaining(['drainer-words', 'tld-suspicious']))
    expect(r.verdict).toBe('danger')
  })
  it('blocks javascript: links', () => {
    expect(checkLink('javascript:alert(1)').verdict).toBe('danger')
  })
  it('does not flag ordinary sites', () => {
    for (const u of ['https://wikipedia.org/wiki/Phishing', 'https://github.com/vitejs/vite', 'https://www.bbc.co.uk/news']) {
      expect(checkLink(u).verdict, u).toBe('safe')
    }
  })
  it('handles junk input', () => {
    expect(checkLink('').findings[0].id).toBe('invalid')
  })
})

describe('brand mentions', () => {
  it('merged brand words are caution, separated ones danger', () => {
    expect(checkLink('https://ledgerinsights.com').verdict).toBe('caution')
    expect(checkLink('https://ledger-live-support.com').verdict).toBe('danger')
  })
})

describe('same name, different ending', () => {
  it('flags brand names on other TLDs', () => {
    expect(checkLink('https://metamask.app').verdict).toBe('danger')
    expect(checkLink('https://netflix.co').verdict).toBe('caution')
  })
})

describe('wallet /connect paths', () => {
  it('flags a wallet-named host whose path is /connect', () => {
    const r = checkLink('https://acme-wallet-secure.example/connect')
    expect(r.findings.map((f) => f.id)).toContain('drainer-words')
    expect(r.verdict).not.toBe('safe')
  })
  it('does not flag a harmless docs.example.com link', () => {
    expect(checkLink('https://docs.example.com/getting-started').verdict).toBe('safe')
  })
  it('does not flag /connect on a non-wallet docs host', () => {
    expect(checkLink('https://docs.example.com/connect').verdict).toBe('safe')
  })
})

