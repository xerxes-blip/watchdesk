import type { Finding } from '../engine'

/** Watchdesk speaks in three plain words. */
export type WatchVerdict = 'safe' | 'warn' | 'block'

export type Source = 'issue' | 'comment' | 'page' | 'text'

export interface Policy {
  /** Domains the team trusts. Links to these (and their subdomains) are never flagged as lookalikes. */
  trustedDomains: string[]
  /** When true, Watchdesk acts on new tickets (labels, priority, internal note). When false it only records a verdict. */
  awayMode: boolean
  /** Optional quiet hours (24h clock, site-local as configured). Inside them Watchdesk behaves as if awayMode were on. */
  quietHours?: { start: number; end: number; utcOffsetMinutes: number }
  /** Raise priority on block verdicts. Never lowers priority. */
  raisePriorityOnBlock: boolean
  /** Priority name to set on block (must exist on the site). */
  blockPriorityName: string
  /** Post an internal (agent-only) note with the verdict. */
  postInternalNote: boolean
  /** Minimum verdict that gets a note and labels. */
  actOn: Exclude<WatchVerdict, 'safe'>
}

export interface Assessment {
  verdict: WatchVerdict
  /** 0-100 */
  score: number
  /** One plain-English sentence. */
  headline: string
  /** Up to 5 short reasons, most serious first. */
  reasons: string[]
  /** What the person handling the ticket should do. */
  advice: string[]
  findings: Finding[]
  links: { url: string; verdict: WatchVerdict }[]
  /** Labels Watchdesk would add. */
  labels: string[]
  /** True when a secret (API key, recovery phrase, private key) is sitting in the text. */
  containsSecret: boolean
  source: Source
  engineVersion: string
}
