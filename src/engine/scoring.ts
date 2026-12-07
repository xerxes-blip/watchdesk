import type { Finding, ScanKind, ScanResult, Severity, Verdict } from './types'

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  info: 0,
  low: 10,
  medium: 25,
  high: 50,
  critical: 100,
}

const ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info']

export function scoreFindings(findings: Finding[]): number {
  const total = findings.reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0)
  return Math.min(100, total)
}

export function verdictFor(score: number, findings: Finding[]): Verdict {
  if (findings.some((f) => f.severity === 'critical')) return 'danger'
  if (score >= 50) return 'danger'
  if (score >= 20) return 'caution'
  return 'safe'
}

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity))
}

/** Remove duplicate ids, keeping the most severe copy. */
export function dedupe(findings: Finding[]): Finding[] {
  const map = new Map<string, Finding>()
  for (const f of findings) {
    const prev = map.get(f.id)
    if (!prev || SEVERITY_WEIGHT[f.severity] > SEVERITY_WEIGHT[prev.severity]) map.set(f.id, f)
  }
  return [...map.values()]
}

const DANGER_ACTION: Record<ScanKind, string> = {
  link: "don't open this link",
  message: "don't trust this message",
  file: "don't open this file",
  wallet: "don't sign this",
  network: 'avoid anything sensitive on this connection',
}

const NOUN: Record<ScanKind, string> = {
  link: 'link',
  message: 'message',
  file: 'file',
  wallet: 'transaction request',
  network: 'connection',
}

export function buildResult(
  kind: ScanKind,
  rawFindings: Finding[],
  opts: { advice?: string[]; details?: Record<string, string>; safeSummary?: string } = {},
): ScanResult {
  const findings = sortFindings(dedupe(rawFindings))
  const score = scoreFindings(findings)
  const verdict = verdictFor(score, findings)
  const top = findings.find((f) => f.severity !== 'info')
  const noun = NOUN[kind]
  let summary: string
  if (verdict === 'danger') {
    summary = `Danger: ${DANGER_ACTION[kind]}. ${top ? top.title + '.' : ''}`.trim()
  } else if (verdict === 'caution') {
    summary = `Caution: take care with this ${noun}. ${top ? top.title + '.' : ''}`.trim()
  } else {
    summary = opts.safeSummary ?? `Looks safe: we didn't find warning signs in this ${noun}.`
  }
  return {
    kind,
    verdict,
    score,
    summary,
    findings,
    advice: opts.advice ?? defaultAdvice(kind, verdict),
    details: opts.details,
  }
}

export function defaultAdvice(kind: ScanKind, verdict: Verdict): string[] {
  if (verdict === 'safe') {
    return [
      'No checker is perfect. If something still feels off, trust your gut and stop.',
      kind === 'link'
        ? 'Prefer typing the address yourself or using a saved bookmark for banks and wallets.'
        : 'Keep your apps and phone updated.',
    ]
  }
  const common: Record<ScanKind, string[]> = {
    link: [
      "Don't open the link. If you already did, don't type passwords or connect your wallet.",
      'Go to the real site by typing the address yourself or using the official app.',
    ],
    message: [
      "Don't reply, click links, or share any codes.",
      'Contact the company through its official app or the number on your card, not the one in the message.',
    ],
    file: [
      "Don't open this file. Delete it unless you are certain who sent it and why.",
      'If you must check it, ask the sender through a different channel whether they really sent it.',
    ],
    wallet: [
      "Don't sign or confirm this in your wallet.",
      'If you already approved something, revoke it with a tool like revoke.cash from the official site.',
    ],
    network: [
      'Avoid banking, wallet or password logins on this network.',
      'Use mobile data or a trusted VPN for anything sensitive.',
    ],
  }
  return common[kind]
}

/** Re-score a result after adding findings from another source (e.g. live threat intel). */
export function mergeFindings(r: ScanResult, extra: Finding[]): ScanResult {
  if (!extra.length) return r
  return buildResult(r.kind, [...r.findings, ...extra], { advice: undefined, details: r.details, safeSummary: r.verdict === 'safe' ? r.summary : undefined })
}
