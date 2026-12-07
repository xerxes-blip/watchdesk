import { BRANDS, FREE_HOSTING, isSelfHost, HIGH_RISK_TLDS, MULTI_PART_SUFFIXES, SHORTENERS, SUSPICIOUS_TLDS, type Brand } from './brands'
import { buildResult } from './scoring'
import type { Finding, ScanResult } from './types'
import { asciiSkeleton, decodeHostname, hasNonAscii, levenshtein, unicodeSkeleton } from './util'

export interface ParsedHost {
  hostname: string
  /** Unicode form for display (punycode decoded). */
  displayHost: string
  registrable: string
  /** Registrable domain without its suffix, e.g. "paypal" for paypal.com. */
  label: string
  suffix: string
  tld: string
  subdomains: string[]
  isIp: boolean
}

export function splitHost(hostname: string): ParsedHost {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[') || /^[0-9a-f:]+$/.test(host) && host.includes(':')
  const parts = host.split('.')
  const tld = parts[parts.length - 1] ?? ''
  let suffixLen = 1
  if (parts.length >= 3 && MULTI_PART_SUFFIXES.has(parts.slice(-2).join('.'))) suffixLen = 2
  const suffix = parts.slice(-suffixLen).join('.')
  const label = isIp ? host : parts[parts.length - suffixLen - 1] ?? ''
  const registrable = isIp ? host : parts.slice(-(suffixLen + 1)).join('.')
  const subdomains = isIp ? [] : parts.slice(0, Math.max(0, parts.length - suffixLen - 1))
  return { hostname: host, displayHost: decodeHostname(host), registrable, label, suffix, tld, subdomains, isIp }
}

/**
 * Clean a pasted link the way browsers do (WHATWG URL): drop every tab/CR/LF anywhere and strip leading/trailing
 * control characters and spaces. Without this, "java\nscript:alert(1)" would look harmless to us but still run.
 */
export function cleanUrlInput(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020\u00a0\u200b\ufeff]+|[\u0000-\u0020\u00a0\u200b\ufeff]+$/g, '')
}

export function normalizeUrlInput(raw: string): { url: URL | null; assumedScheme: boolean; error?: string } {
  const input = cleanUrlInput(raw)
  if (!input) return { url: null, assumedScheme: false, error: 'Paste a link to check.' }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[^/:]+:\d+/.test(input)
  try {
    if (hasScheme) return { url: new URL(input), assumedScheme: false }
    return { url: new URL('https://' + input), assumedScheme: true }
  } catch {
    return { url: null, assumedScheme: false, error: "That doesn't look like a web address." }
  }
}

function officialBrand(registrable: string): Brand | undefined {
  return BRANDS.find((b) => b.domains.includes(registrable)) ?? (isSelfHost(registrable) ? { name: 'STANDBY', domains: [registrable] } : undefined)
}

function brandLabels(b: Brand): string[] {
  return b.domains.map((d) => splitHost(d).label).filter((l) => l.length >= 3)
}

/** Returns the brand this host imitates, plus how. */
export function findImpersonation(p: ParsedHost): { brand: Brand; how: string; severity: 'medium' | 'high' | 'critical' } | null {
  if (p.isIp || officialBrand(p.registrable)) return null
  const uniLabel = unicodeSkeleton(decodeHostname(p.label))
  const unicodeUsed = p.label.startsWith('xn--') || hasNonAscii(p.label)
  const ascii = asciiSkeleton(uniLabel)
  const hyphenated = asciiSkeleton(unicodeSkeleton(p.displayHost)).replace(/[^a-z0-9.-]/g, '')
  const fullHostSkeleton = hyphenated.replace(/-/g, '')

  for (const brand of BRANDS) {
    for (const bl of brandLabels(brand)) {
      // 1. Unicode homoglyph: label renders like the brand.
      if (unicodeUsed && (uniLabel === bl || ascii === bl)) {
        return { brand, how: `uses look-alike letters to spell "${bl}"`, severity: 'critical' }
      }
      // 2. Digit/letter swaps like paypa1, g00gle, rnetamask.
      if (p.label !== bl && ascii === bl) {
        return { brand, how: `swaps letters/numbers to look like "${bl}"`, severity: 'critical' }
      }
      // Same name, different ending (paypal.co, metamask.app).
      if (p.label === bl) {
        return { brand, how: `uses the "${bl}" name with a different ending (.${p.suffix})`, severity: brand.crypto ? 'high' : 'medium' }
      }
      // 3. Typo distance (paypall, metamsk, coinbsae).
      const dist = levenshtein(ascii, bl)
      const maxDist = bl.length >= 8 ? 2 : bl.length >= 6 ? 1 : 0
      if (dist > 0 && dist <= maxDist) {
        return { brand, how: `is one or two letters away from "${bl}"`, severity: 'high' }
      }
    }
    // 4. Brand name stuffed into another domain: metamask-wallet.io, paypal.com.secure-login.ru
    const kw = brand.keyword
    // Short names (okx) only count as a separate word (okx-wallet.com, okx.claim-now.io), never inside words (tokxy).
    const kwHit = kw && (kw.length >= 4 ? fullHostSkeleton.includes(kw) : new RegExp(`(^|[.-])${kw}([.-]|$)`).test(hyphenated))
    if (kw && kwHit) {
      // As a separate word (metamask-wallet, paypal.com.evil) it's a strong signal; merged into another word less so.
      const separate = new RegExp(`(^|[.-])${kw}([.-]|$)`).test(hyphenated)
      return {
        brand,
        how: `puts "${brand.name}" in the address but isn't ${brand.domains[0]}`,
        severity: separate || brand.crypto && /wallet|support|claim|airdrop|connect|verify|login/.test(fullHostSkeleton) ? 'high' : 'medium',
      }
    }
    // Official domain used as a subdomain, e.g. x.com.verify-account.site
    for (const d of brand.domains) {
      if (p.subdomains.length && p.displayHost.startsWith(d + '.')) {
        return { brand, how: `starts with "${d}" but actually belongs to ${p.registrable}`, severity: 'high' }
      }
    }
  }
  return null
}

const LATIN = /[a-z\u00c0-\u024f]/i
const OTHER_LOOKALIKE_SCRIPTS = /[\u0370-\u03ff\u0400-\u052f\u0530-\u058f\u13a0-\u13ff\u1d00-\u1d7f\u2100-\u214f\uff00-\uffef]|[\ud835]/
/** True when one DNS label mixes Latin letters with Greek, Cyrillic, Armenian, Cherokee or other look-alike letters. */
export function mixedScript(label: string): boolean {
  return LATIN.test(label) && OTHER_LOOKALIKE_SCRIPTS.test(label)
}

const DRAINER_WORDS = [
  'claim', 'airdrop', 'connect-wallet', 'connectwallet', 'wallet-connect', 'walletconnect', 'seed', 'mnemonic',
  'recovery-phrase', 'restore', 'rectify', 'sync-wallet', 'validate', 'unlock', 'free-mint', 'freemint',
  'giveaway', 'reward', 'bonus', 'eligibility', 'allocation', 'migrate', 'revoke-now', 'dapp-fix', 'whitelist',
]
const PHISH_WORDS = ['verify', 'login', 'signin', 'sign-in', 'secure', 'account-update', 'update-account', 'suspended', 'unlock', 'billing', 'confirm']
const RISKY_DOWNLOAD = /\.(exe|scr|apk|msi|bat|cmd|js|vbs|jar|ps1|hta|dmg|pkg|iso|lnk)(\?|#|$)/i

const REDIRECT_PARAMS = /^(url|u|q|redirect|redir|redirect_url|redirecturl|goto|target|dest|destination|link|to|out|r|rurl)$/i

/** If a query parameter carries an absolute http(s) link to a different, non-official site, return that host. */
export function offSiteRedirect(url: URL, registrable: string): string | null {
  for (const [k, v] of url.searchParams) {
    if (!REDIRECT_PARAMS.test(k) || !/^https?:\/\//i.test(v)) continue
    try {
      const h = splitHost(new URL(v).hostname)
      if (h.registrable !== registrable && !officialBrand(h.registrable)) return h.displayHost
    } catch { /* ignore */ }
  }
  return null
}

export function checkLink(input: string): ScanResult {
  const raw = cleanUrlInput(input)
  const { url, assumedScheme, error } = normalizeUrlInput(raw)
  if (!url || (/^(https?|ftp):$/.test(url.protocol) && !url.hostname)) {
    // Never show a green "Looks safe" for something we couldn't even read.
    const r = buildResult('link', [{ id: 'invalid', severity: 'medium', title: 'Not a valid link', detail: error ?? "This doesn't look like a web address, so we can't check where it goes." }], {
      advice: ['Check you copied the full address, starting with https://', "If someone sent it to you, don't try to open it until you have the full, real address."],
    })
    return { ...r, summary: "Caution: we couldn't read that as a link, so we can't vouch for it." }
  }
  const f: Finding[] = []
  const proto = url.protocol
  if (proto === 'javascript:' || proto === 'data:' || proto === 'vbscript:') {
    f.push({ id: 'script-scheme', severity: 'critical', title: 'This "link" runs code instead of opening a page', detail: `It starts with "${proto}", which can run hidden code in your browser.` })
    return buildResult('link', f, { details: { Address: raw.trim().slice(0, 120) } })
  }
  if (proto !== 'http:' && proto !== 'https:') {
    f.push({ id: 'odd-scheme', severity: 'medium', title: `Unusual link type (${proto})`, detail: 'This opens an app or file rather than a normal website. Only continue if you expected it.' })
  }

  const p = splitHost(url.hostname)
  const official = officialBrand(p.registrable)

  if (proto === 'http:' && !assumedScheme) {
    f.push({ id: 'no-https', severity: 'medium', title: "Connection isn't encrypted (http, not https)", detail: 'Anything you type on this page could be read by others on the same network. Real banks and wallets always use https.' })
  }
  // Only web-style addresses have a "user@host" part; mailto:name@site.com is just an email address.
  if (/^(https?|ftp|wss?):$/.test(proto) && (url.username || url.password || /^[^/?#]*@/.test(raw.replace(/^[a-z]+:\/\//i, '')))) {
    f.push({ id: 'at-sign', severity: 'high', title: 'Hidden real address using "@"', detail: `Everything before the "@" is ignored. This link actually goes to ${p.displayHost}.` })
  }
  if (p.isIp) {
    f.push({ id: 'ip-host', severity: 'high', title: 'Uses a raw number address instead of a name', detail: 'Legitimate companies use named websites. Scam pages often use bare IP addresses to avoid being traced.' })
  }
  const imp = findImpersonation(p)
  if (p.hostname.includes('xn--') || hasNonAscii(raw.split(/[/?#]/).slice(0, 3).join('/'))) {
    // Mixed alphabets in one name (Latin + Cyrillic/Greek…) or a brand look-alike is a strong trick signal.
    // A normal international name in one script (münchen.de, 例え.jp) is only a caution.
    const strong = !!imp || p.displayHost.split('.').some(mixedScript)
    f.push({ id: 'punycode', severity: strong ? 'high' : 'medium', title: 'Uses special characters that can disguise the address', detail: `The address really reads "${p.hostname}" but displays as "${p.displayHost}". Attackers use this to make fake sites look real.` })
  }
  if (imp) {
    f.push({ id: 'lookalike', severity: imp.severity, title: imp.severity === 'medium' ? `Uses the name ${imp.brand.name} but isn't their site` : `Pretends to be ${imp.brand.name}`, detail: `"${p.displayHost}" ${imp.how}. The real site is ${imp.brand.domains[0]}.` })
  }
  if (!p.isIp && HIGH_RISK_TLDS.has(p.tld)) {
    f.push({ id: 'tld-high', severity: 'medium', title: `Ends in ".${p.tld}", which scammers use a lot`, detail: 'These endings are free or confusing (".zip" looks like a file) and show up heavily in phishing reports.' })
  } else if (!p.isIp && SUSPICIOUS_TLDS.has(p.tld) && !official) {
    f.push({ id: 'tld-suspicious', severity: 'low', title: `Ends in ".${p.tld}"`, detail: 'This ending is cheap and often used by short-lived scam sites. Not proof of anything on its own.' })
  }
  if (p.subdomains.length >= 4) {
    f.push({ id: 'many-subdomains', severity: 'medium', title: 'Unusually long chain of sub-addresses', detail: `The real owner is "${p.registrable}"; the extra parts in front are there to confuse.` })
  } else if (p.subdomains.length === 3 && !official) {
    f.push({ id: 'many-subdomains', severity: 'low', title: 'Several sub-addresses in front of the real domain', detail: `The site actually belongs to "${p.registrable}".` })
  }
  if (SHORTENERS.has(p.hostname) || SHORTENERS.has(p.registrable)) {
    f.push({ id: 'shortener', severity: 'medium', title: 'Shortened link hides where it really goes', detail: "We can't see the final destination offline. Ask the sender for the full link, or expand it with a link-preview tool." })
  }
  if (FREE_HOSTING.has(p.suffix) && !official) {
    f.push({ id: 'free-hosting', severity: 'low', title: 'Hosted on a free website service', detail: `Anyone can create a page on ${p.suffix}. Big brands rarely run login pages there.` })
  }
  if (url.port && !['80', '443'].includes(url.port)) {
    f.push({ id: 'odd-port', severity: 'low', title: `Uses an unusual port (:${url.port})`, detail: 'Normal websites rarely need this. It can signal a hastily set-up server.' })
  }

  const pathAndHost = (p.displayHost + url.pathname + url.search + url.hash).toLowerCase()
  const drainerHits = official ? [] : DRAINER_WORDS.filter((w) => pathAndHost.includes(w))
  // A bait word in the domain name itself, on a cheap/abused ending, is a drainer pattern even with one word.
  const hostBait = drainerHits.some((w) => p.displayHost.includes(w)) && (SUSPICIOUS_TLDS.has(p.tld) || HIGH_RISK_TLDS.has(p.tld))
  // "/connect" alone is common on real products, so only flag it when the host already looks like a wallet.
  // Do not use a raw includes("connect") — that would hit "connection" or "connecticut".
  const connectPath = url.pathname.toLowerCase().split('/').filter(Boolean).some((seg) => /^(connect|wc|walletconnect|wallet-connect|connect-wallet)(?:[-.].*)?$/.test(seg))
  const walletHost = /(^|[.-])(wallet|metamask|phantom|ledger|trezor|web3|dapp|nft|crypto)([.-]|$)/i.test(p.displayHost)
  const walletConnectPath = !official && connectPath && walletHost
  if (drainerHits.length || walletConnectPath) {
    const bits = drainerHits.length ? drainerHits.map((w) => `"${w}"`).join(', ') : '"wallet" in the host with a /connect path'
    f.push({
      id: 'drainer-words',
      severity: drainerHits.length >= 2 || hostBait || walletConnectPath ? 'high' : 'medium',
      title: 'Uses wallet-drainer bait words',
      detail: `Contains ${bits}. Fake "claim", "connect" and "airdrop" pages are the #1 way crypto wallets get emptied.`,
    })
  }
  const phishHits = official ? [] : PHISH_WORDS.filter((w) => pathAndHost.includes(w) && !drainerHits.includes(w))
  if (phishHits.length) {
    f.push({ id: 'phish-words', severity: 'low', title: 'Uses account-scare words', detail: `Contains ${phishHits.map((w) => `"${w}"`).join(', ')}, common on fake login pages.` })
  }
  const redirTarget = offSiteRedirect(url, p.registrable)
  if (redirTarget) {
    f.push({ id: 'redirect-param', severity: 'medium', title: 'Link bounces you to another site', detail: `The address carries a redirect to ${redirTarget}. Scammers use trusted sites' redirect links to hide where you really end up.` })
  }
  if (RISKY_DOWNLOAD.test(url.pathname)) {
    f.push({ id: 'download', severity: 'medium', title: 'Link downloads a program', detail: 'Opening it would download an app or script, which can install malware.' })
  }
  if (raw.length > (official ? 2000 : 150)) {
    f.push({ id: 'long-url', severity: 'low', title: 'Very long, cluttered link', detail: 'Long links can hide the real address in the noise.' })
  }
  if ((raw.match(/%[0-9a-f]{2}/gi) ?? []).length > 6) {
    f.push({ id: 'encoded', severity: 'low', title: 'Heavily disguised characters', detail: 'Lots of encoded characters can be used to hide what the link does.' })
  }
  if (official && !f.some((x) => x.severity !== 'info')) {
    f.push({ id: 'official', severity: 'info', title: `Official ${official.name} address`, detail: `${p.registrable} is a known official domain.` })
  }

  return buildResult('link', f, {
    safeSummary: official
      ? `Looks safe: this is the official ${official.name} website.`
      : "Looks safe: we didn't find warning signs in this link.",
    details: {
      'Real destination': p.displayHost + (p.displayHost !== p.hostname ? `  (${p.hostname})` : ''),
      'Site owner (domain)': p.registrable,
      Secure: proto === 'https:' ? 'Yes (https)' : proto === 'http:' ? 'No (http)' : proto,
    },
  })
}
