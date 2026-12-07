import type { Finding, Severity } from '../engine'
import { decodeCalldata } from '../engine'

/**
 * Extra rules for work tickets. STANDBY's engine was tuned for personal SMS/DMs; Jira and JSM tickets have
 * their own scam shapes (invoice/bank-detail fraud, MFA push fatigue, leaked tokens, wallet drainers in
 * "support" tickets) and their own false-positive traps ("password reset" is a normal ticket, "blocked" is
 * a normal status).
 */
interface Rule {
  id: string
  severity: Severity
  title: string
  detail: string
  patterns: RegExp[]
}

export const WORKPLACE_RULES: Rule[] = [
  {
    id: 'bank-detail-change', severity: 'high', title: 'Asks to change bank or payment details',
    detail: 'Changing where money is paid is the core of invoice and payroll fraud. Confirm by phoning a number you already have, never one in the ticket.',
    patterns: [
      /\b(change|update|new|updated|switch)\b[^.!?\n]{0,40}\b(bank|banking|account|payment|remittance|wire|payroll|direct deposit)\s*(details?|info(rmation)?|number|instructions)\b/i,
      /\b(bank|account|payment|remittance)\s*(details?|instructions)\b[^.!?\n]{0,40}\b(have\s+)?(changed|updated)\b/i,
      /\b(pay|send|remit)\b[^.!?\n]{0,30}\b(to\s+)?(our|the)\s+new\s+(account|bank)\b/i,
      /\b(iban|swift|routing number|sort code)\b[^.!?\n]{0,40}\b(new|changed|updated)\b/i,
    ],
  },
  {
    id: 'exec-pressure', severity: 'medium', title: 'Boss-style secrecy or pressure',
    detail: '"Keep this between us" or "I am in a meeting, just do it" is how CEO-fraud requests get past normal checks.',
    patterns: [
      /\b(keep (this|it) (confidential|between us|quiet)|don'?t tell (anyone|the team))\b/i,
      /\b(i'?m|i am)\s+(in a meeting|travel(l)?ing|on a flight|unavailable)\b[^.!?\n]{0,60}\b(just|quickly|asap|need you to)\b/i,
      /\b(ceo|cfo|director|managing director|founder)\b[^.!?\n]{0,40}\b(asked|needs|wants)\b[^.!?\n]{0,40}\b(gift cards?|wire|transfer|payment)\b/i,
    ],
  },
  {
    id: 'mfa-push', severity: 'high', title: 'Asks someone to approve a login prompt',
    detail: 'Attackers who have a password spam MFA prompts and then ask the victim to tap Approve. Never approve a prompt you did not start.',
    patterns: [
      /\b(approve|accept|tap|click|confirm)\b[^.!?\n]{0,25}\b(the\s+)?(mfa|2fa|push|duo|okta|authenticator|login|sign[\s-]*in)\s*(prompt|request|notification|push)?\b/i,
      /\b(read|send|tell|share)\b[^.!?\n]{0,25}\b(the\s+)?(number|code)\b[^.!?\n]{0,25}\b(authenticator|on your (phone|screen))\b/i,
    ],
  },
  {
    id: 'wallet-drain', severity: 'high', title: 'Wallet-drain bait',
    detail: '"Connect your wallet", "sign to claim" and unlimited approvals are how drainer sites empty crypto wallets in one click.',
    patterns: [
      /\bconnect\s+(your\s+)?(wallet|metamask|phantom|trust\s*wallet|ledger)\b/i,
      /\b(sign|approve)\b[^.!?\n]{0,30}\b(to\s+)?(claim|unlock|receive|verify|migrate|activate)\b/i,
      /\b(setapprovalforall|unlimited\s+(approval|allowance)|increaseallowance|permit2?\s+signature)\b/i,
      /\b(migrate|upgrade|synchroni[sz]e|validate)\s+(your\s+|my\s+)?(?:[\w][\w.-]{0,29}\s+){0,2}(tokens?|wallet|nft|assets)\b/i,
      /\b(drainer|wallet\s*drain(er|ing)?)\b/i,
    ],
  },
  {
    id: 'credential-harvest', severity: 'medium', title: 'Sends people to log in through a link',
    detail: 'A ticket that asks you to sign in or "re-verify" through its own link is the classic credential-phishing move. Open the service from your bookmarks instead.',
    patterns: [
      /\b(log\s*in|sign\s*in|re-?verify|verify|validate|confirm)\b[^.!?\n]{0,40}\b(here|below|this link|the link|following link|at)\b/i,
      /\b(shared|sent)\s+(you\s+)?(a\s+)?(document|file|invoice|voicemail)\b[^.!?\n]{0,40}\b(sign\s*in|log\s*in|view)\b/i,
    ],
  },
]

/** Secrets people paste into tickets by accident. Each is high: rotate it. */
const SECRET_PATTERNS: { id: string; name: string; re: RegExp }[] = [
  { id: 'aws-key', name: 'AWS access key', re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: 'github-token', name: 'GitHub token', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b/ },
  { id: 'slack-token', name: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'atlassian-token', name: 'Atlassian API token', re: /\bATATT[A-Za-z0-9_\-=]{30,}\b/ },
  { id: 'openai-key', name: 'AI API key', re: /\bsk-(proj-|ant-)?[A-Za-z0-9_-]{32,}\b/ },
  { id: 'stripe-key', name: 'Stripe secret key', re: /\b(sk|rk)_live_[A-Za-z0-9]{20,}\b/ },
  { id: 'google-key', name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: 'pem-key', name: 'private key block', re: /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY( BLOCK)?-----/ },
]

export function detectWorkplaceSecrets(text: string): Finding[] {
  const out: Finding[] = []
  for (const s of SECRET_PATTERNS) {
    if (s.re.test(text)) {
      out.push({
        id: `secret:${s.id}`,
        severity: 'high',
        title: `A ${s.name} is pasted in this ticket`,
        detail: 'Anyone who can see this ticket can use it. Rotate (revoke and re-issue) it now, then remove it from the ticket history.',
      })
    }
  }
  return out
}

/** Find raw EVM calldata pasted in text and flag dangerous approvals. */
export function detectCalldata(text: string): Finding[] {
  const out: Finding[] = []
  const blobs = text.match(/0x[0-9a-fA-F]{8}(?:[0-9a-fA-F]{64})+/g) ?? []
  for (const blob of blobs.slice(0, 5)) {
    const call = decodeCalldata(blob)
    if (!call || call.malformed) continue
    if (call.name === 'setApprovalForAll' && call.args[1] === true) {
      out.push({ id: 'calldata-approve-all', severity: 'critical', title: 'Contains a "give away all my NFTs" approval', detail: 'This transaction data grants another address control of every NFT in a collection. Nobody should sign it because a ticket asked.' })
    } else if (call.name === 'approve' || call.name === 'increaseAllowance' || call.name === 'permit' || call.name === 'permit2.approve') {
      const amount = call.args[1]
      const unlimited = typeof amount === 'bigint' && amount >= (1n << 200n)
      out.push({
        id: 'calldata-approve', severity: unlimited ? 'critical' : 'high',
        title: unlimited ? 'Contains an unlimited token approval' : 'Contains a token approval',
        detail: 'This transaction data lets another address spend tokens from the signer\'s wallet. Treat any ticket asking someone to sign it as an attack.',
      })
    } else if (call.name === 'transfer' || call.name === 'transferFrom') {
      out.push({ id: 'calldata-transfer', severity: 'medium', title: 'Contains a token transfer', detail: 'Pasted transaction data that moves tokens. Check who asked for it and why, outside this ticket.' })
    }
  }
  return out
}

export function runWorkplaceRules(text: string): Finding[] {
  const out: Finding[] = []
  for (const rule of WORKPLACE_RULES) {
    const hits: string[] = []
    for (const re of rule.patterns) {
      const m = text.match(re)
      if (m) hits.push(m[0].trim().toLowerCase())
    }
    if (hits.length) {
      const quoted = [...new Set(hits)].slice(0, 2).map((h) => `"${h.length > 40 ? h.slice(0, 39) + '…' : h}"`).join(', ')
      out.push({ id: rule.id, severity: rule.severity, title: rule.title, detail: `${rule.detail} Spotted: ${quoted}.` })
    }
  }
  return out
}

const ASKS_TO_SEND = /\b(send|share|give|provide|tell|reply\s+with|type|enter|confirm)\b[^.!?\n]{0,40}\b(your\s+)?(password|passcode|login details|card number|cvv|cvc|pin)\b/i

/**
 * Calibrate STANDBY's personal-message findings for a work queue.
 * - "urgent", "blocked", "locked out" are everyday ticket words: alone they are only low.
 * - "password" in "I forgot my password" is a normal request; only asking someone to SEND a password counts.
 * - "support team" is how real help desks sign off; fake-support only counts with a channel move or wallet fix.
 */
export function calibrate(findings: Finding[], text: string): Finding[] {
  const ids = new Set(findings.map((f) => f.id))
  const linkInText = /(?:https?:\/\/|www\.)/i.test(text)
  const walletBait = /\b(wallet|metamask|phantom|ledger|trezor|web3|dapp)\b/i.test(text)
  const strongSignals = ['seed-request', 'otp-request', 'contains-seed', 'payment', 'remote-access', 'phish-combo'].some((id) => ids.has(id)) || findings.some((f) => f.id.startsWith('link:')) || (linkInText && walletBait)
  return findings.map((f) => {
    if (f.id === 'urgency' && !strongSignals) return { ...f, severity: 'low' }
    if (f.id === 'credentials' && !ASKS_TO_SEND.test(text)) return { ...f, severity: 'info', title: 'Mentions passwords or account details', detail: 'Normal for help-desk tickets. It only becomes a problem if someone is asked to send a password or code.' }
    if (f.id === 'fake-support' && !/\b(whatsapp|telegram|signal|discord|wallet)\b/i.test(text)) return { ...f, severity: 'low' }
    if (f.id === 'impersonation' && !strongSignals) return { ...f, severity: 'low' }
    if (f.id === 'prize' && !strongSignals && !/\b(airdrop|giveaway|free\s+(crypto|usdt|btc|eth|nft))\b/i.test(text)) return { ...f, severity: 'low' }
    return f
  })
}
