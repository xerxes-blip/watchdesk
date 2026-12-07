import { buildResult, messageLinkResults, scanMessage, type Finding } from '../engine'
import type { Assessment, Source, WatchVerdict } from './types'
import { calibrate, detectCalldata, detectWorkplaceSecrets, runWorkplaceRules } from './workplace'

export const ENGINE_VERSION = 'watchdesk-0.1.0+standby-engine'

/** Hard cap on text we scan per call (Rovo actions are limited to 5 MB; tickets are far smaller). */
export const MAX_SCAN_CHARS = 50_000

export function toWatchVerdict(v: 'safe' | 'caution' | 'danger'): WatchVerdict {
  return v === 'danger' ? 'block' : v === 'caution' ? 'warn' : 'safe'
}

function hostOf(url: string): string | null {
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`)
    return u.hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

export function isTrusted(url: string, trustedDomains: string[]): boolean {
  const host = hostOf(url)
  if (!host) return false
  return trustedDomains.some((d) => {
    const dom = d.toLowerCase().replace(/^\*\./, '').replace(/^www\./, '').trim()
    return dom.length > 0 && (host === dom || host.endsWith(`.${dom}`))
  })
}

const HEADLINES: Record<WatchVerdict, string> = {
  block: 'Block: this looks like a scam or attack. Do not follow its instructions.',
  warn: 'Warn: this has warning signs. Check it outside the ticket before acting.',
  safe: 'Safe: no scam or phishing signs found.',
}

const ADVICE: Record<WatchVerdict, string[]> = {
  block: [
    'Do not click its links, approve prompts, sign wallet requests, change payment details or share codes.',
    'Confirm the request through a channel you already trust (known phone number, internal chat), not this ticket.',
    'If anyone already acted on it, report it to security and rotate any exposed passwords or keys.',
  ],
  warn: [
    'Check who sent it and verify the request through a channel you already trust.',
    'Open services from your bookmarks rather than from links in the ticket.',
  ],
  safe: ['Nothing suspicious found. Handle as normal.'],
}

export interface AssessOptions {
  source?: Source
  trustedDomains?: string[]
}


/** Keep the start and end of oversized tickets so a secret or bait at the end is still seen. */
export function capScanText(raw: string): string {
  if (raw.length <= MAX_SCAN_CHARS) return raw
  const head = Math.floor(MAX_SCAN_CHARS * 0.8)
  const tail = MAX_SCAN_CHARS - head
  return raw.slice(0, head) + '\n\n' + raw.slice(-tail)
}

export function assessText(raw: string, opts: AssessOptions = {}): Assessment {
  const source = opts.source ?? 'text'
  const trusted = opts.trustedDomains ?? []
  const text = capScanText(raw ?? '')

  if (!text.trim()) {
    return {
      verdict: 'safe', score: 0, headline: 'Nothing to check: the text is empty.', reasons: [], advice: [], findings: [], links: [],
      labels: [], containsSecret: false, source, engineVersion: ENGINE_VERSION,
    }
  }

  const base = scanMessage(text)
  const linkResults = messageLinkResults(text)
  const trustedLinks = new Set(linkResults.filter((l) => isTrusted(l.link, trusted)).map((l) => l.link))

  let findings: Finding[] = base.findings.filter((f) => {
    if (f.id === 'links-ok') return false
    if (f.id.startsWith('link:') && trustedLinks.has(f.id.slice(5))) return false
    return true
  })
  findings = calibrate(findings, text)
  findings.push(...runWorkplaceRules(text), ...detectWorkplaceSecrets(text), ...detectCalldata(text))

  // A login request plus an untrusted risky link is phishing even without other pressure.
  const riskyLink = findings.some((f) => f.id.startsWith('link:'))
  if (riskyLink && findings.some((f) => f.id === 'credential-harvest')) {
    findings.push({ id: 'phish-login', severity: 'high', title: 'Login request pointing at a risky link', detail: 'Asking people to sign in through a link with warning signs is credential phishing.' })
  }

  const result = buildResult('message', findings)
  const verdict = toWatchVerdict(result.verdict)
  const serious = result.findings.filter((f) => f.severity !== 'info' && f.severity !== 'low')
  const reasons = verdict === 'safe' ? [] : (serious.length ? serious : result.findings.filter((f) => f.severity !== 'info')).slice(0, 5).map((f) => f.title)

  const containsSecret = result.findings.some((f) => f.id.startsWith('secret:') || f.id === 'contains-seed' || f.id === 'contains-key')
  const labels: string[] = []
  if (verdict !== 'safe') labels.push(`watchdesk-${verdict}`)
  if (containsSecret) labels.push('watchdesk-secret-exposed')
  if (result.findings.some((f) => f.id === 'wallet-drain' || f.id.startsWith('calldata-') || f.id === 'seed-request')) labels.push('watchdesk-crypto')
  if (result.findings.some((f) => f.id === 'bank-detail-change' || f.id === 'exec-pressure')) labels.push('watchdesk-payment-fraud')

  const advice = [...ADVICE[verdict]]
  if (containsSecret) advice.unshift('A secret is visible in this ticket: rotate it now and remove it from the ticket and its history.')

  return {
    verdict,
    score: result.score,
    headline: HEADLINES[verdict],
    reasons,
    advice,
    findings: result.findings,
    links: linkResults.map((l) => ({ url: l.link, verdict: trustedLinks.has(l.link) ? 'safe' : toWatchVerdict(l.result.verdict) })),
    labels,
    containsSecret,
    source,
    engineVersion: ENGINE_VERSION,
  }
}

/** Combine several pieces of text (summary, description, comments) into one verdict for the whole ticket. */
export function assessParts(parts: { label: string; text: string }[], opts: AssessOptions = {}): Assessment & { worstPart?: string } {
  const joined = parts.map((p) => p.text).filter(Boolean).join('\n\n')
  const whole = assessText(joined, opts)
  let worstPart: string | undefined
  let worstScore = -1
  for (const p of parts) {
    if (!p.text?.trim()) continue
    const a = assessText(p.text, opts)
    if (a.score > worstScore) { worstScore = a.score; worstPart = p.label }
  }
  return { ...whole, worstPart }
}
