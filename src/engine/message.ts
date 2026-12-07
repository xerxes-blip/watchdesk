import { checkLink } from './link'
import { buildResult } from './scoring'
import { detectSecrets } from './seed'
import type { Finding, ScanResult, Severity } from './types'
import { truncate } from './util'

const TLD = '(?:com|net|org|io|co|xyz|app|me|info|biz|ly|gg|top|site|online|live|link|click|tk|ml|ga|cf|gq|zip|mov|ru|cn|ng|uk|us|finance|exchange|cash|claims|support|shop|vip|pro|cc|to|sh|fi|dev|ai)'
const URL_RE = new RegExp(
  String.raw`(?:(?:https?|hxxps?):\/\/[^\s<>"')\]]+)|(?:www\.[^\s<>"')\]]+)|(?:(?<![@\w.-])(?:[a-z0-9-]+\.)+` + TLD + String.raw`(?:\/[^\s<>"')\]]*)?(?![\w-]))`,
  'gi',
)

export function extractLinks(text: string): string[] {
  const found = text.match(URL_RE) ?? []
  const cleaned = found
    .map((u) => u.replace(/^hxxp/i, 'http').replace(/[.,;:!?]+$/, ''))
    .filter((u) => !/^\d+(\.\d+)+$/.test(u))
  return [...new Set(cleaned)]
}

interface Rule {
  id: string
  severity: Severity
  title: string
  detail: string
  patterns: RegExp[]
}

const BRAND_NAMES = 'paypal|google|apple|microsoft|amazon|netflix|facebook|instagram|whatsapp|twitter|telegram|metamask|binance|coinbase|uniswap|opensea|phantom|trust ?wallet|ledger|trezor|kraken|bybit|okx|kucoin|chase|wells fargo|bank of america|gtbank|gtb|opay|access bank|first bank|zenith|uba|kuda|moniepoint|palmpay|dhl|fedex|ups|usps|irs|hmrc|efcc|cbn'

const RULES: Rule[] = [
  {
    id: 'seed-request', severity: 'critical', title: 'Asks for your recovery phrase or private key',
    detail: 'No real company, support agent or app will EVER ask for these. Anyone who has them can take everything in your wallet.',
    patterns: [/\b(seed|recovery|secret|backup|mnemonic)[\s-]*(phrase|words?|key)\b/i, /\bprivate[\s-]*key\b/i, /\b(12|twelve|24|twenty[\s-]*four)[\s-]*(word|words)\b/i, /\bkeystore\b/i, /\b(import|enter|type)\s+your\s+(wallet|phrase)\b/i],
  },
  {
    id: 'otp-request', severity: 'high', title: 'Asks for a one-time code or PIN',
    detail: 'Codes sent to your phone are the key to your account. Sharing one lets someone log in as you or move your money.',
    patterns: [/\b(otp|one[\s-]*time\s*(pass(word|code)?|code|pin))\b/i, /\b(verification|security|authentication|login|6[\s-]*digit|4[\s-]*digit)\s*code\b/i, /\b(send|share|give|tell|read|forward)\b[^.]{0,30}\b(code|pin|otp)\b/i, /\bcode\s+(we|that was|was)\s+(just\s+)?sent\b/i, /\b(atm|card)\s*pin\b/i, /\b(code|otp|pin)\b[^.!?]{0,60}\b(by mistake|mistakenly|wrong number|in error)\b/i, /\b(by mistake|mistakenly|wrong number)\b[^.!?]{0,60}\b(code|otp|pin|send it|forward it)\b/i],
  },
  {
    id: 'credentials', severity: 'high', title: 'Asks for passwords or personal ID details',
    detail: 'Real companies never ask you to send passwords, card numbers or ID numbers by message.',
    patterns: [/\b(password|passcode|login details|card number|cvv|cvc|expiry date|bvn|nin\b|ssn|social security|mother'?s maiden)\b/i],
  },
  {
    id: 'urgency', severity: 'medium', title: 'Rushes you with urgency or threats',
    detail: 'Scammers create panic so you act before thinking. Real companies give you time.',
    patterns: [/\burgent(ly)?\b/i, /\bimmediately\b/i, /\bwithin\s+\d+\s*(hours?|hrs?|minutes?|mins?)\b/i, /\b(act|respond|reply)\s+now\b/i, /\b(suspend(ed)?|locked|blocked|deactivat(ed|ion)|restricted|frozen|terminated)\b/i, /\b(final|last)\s+(notice|warning|chance|reminder)\b/i, /\b(expires?|expiring)\s+(today|soon|in)\b/i, /\bunusual (sign[\s-]*in|activity|login)\b/i, /\blegal action\b/i, /\barrest\b/i],
  },
  {
    id: 'prize', severity: 'medium', title: 'Promises a prize, reward or free money',
    detail: "If you didn't enter, you didn't win. \"Free\" crypto and prizes are the classic bait.",
    patterns: [/\byou('ve| have)?\s+(won|been selected|been chosen)\b/i, /\bwinner\b/i, /\bcongratulations\b/i, /\b(prize|lottery|jackpot|sweepstakes?)\b/i, /\bfree\s+(gift|money|crypto|usdt|btc|eth|nft|mint|iphone)\b/i, /\b(airdrop|giveaway)\b/i, /\bclaim\s+(your|now|it|the)\b/i, /\beligible\b/i, /\bunclaimed\b/i],
  },
  {
    id: 'investment', severity: 'medium', title: 'Promises guaranteed or doubled returns',
    detail: 'Nobody can guarantee profits. "Double your money" offers are almost always scams.',
    patterns: [/\bguaranteed\s+(profit|returns?|income)\b/i, /\b(double|triple|10x|100x)\s+(your|the)?\s*(money|crypto|investment|btc|eth|usdt)\b/i, /\brisk[\s-]*free\b/i, /\b\d{2,4}%\s+(daily|weekly|profit|returns?|roi)\b/i, /\bsend\s+\d+[^.]{0,20}(get|receive)\s+\d+/i],
  },
  {
    id: 'payment', severity: 'medium', title: 'Asks you to send money, gift cards or crypto',
    detail: 'Requests to pay a "fee", buy gift cards or send crypto are hard to reverse and a common scam ending.',
    patterns: [/\bgift\s*cards?\b/i, /\b(send|transfer|pay|deposit)\b[^.]{0,25}\b(usdt|usdc|btc|eth|bitcoin|crypto|money|funds|naira|ngn|\$|dollars?)\b/i, /\b(processing|release|clearance|unlock|activation|gas|withdrawal|tax)\s+fee\b/i, /\b(wire|western union|moneygram|bank transfer)\b/i, /\bpay(ment)?\s+(now|immediately|today)\b/i],
  },
  {
    id: 'fake-support', severity: 'high', title: 'Fake "support" pushing you to another chat',
    detail: 'Real support never DMs you first, and never moves you to WhatsApp or Telegram to "fix" or "validate" your wallet.',
    patterns: [/\b(support|help\s*desk|customer\s*(care|service)|technical|tech|admin|moderator|security)\s+(team|agent|desk|department)\b/i, /\b(contact|message|dm|chat|reach)\s+(us|me|our\s+\w+)\s+(on|via|through)\s+(whatsapp|telegram|signal|discord)\b/i, /\b(validate|rectify|sync|resolve|fix|restore)\s+(your\s+|my\s+)?(?:[\w][\w.-]{0,29}\s+){0,2}(wallet|account|issue|transaction)\b/i, /\bwallet\s*(connect|validation|rectification|sync)\b/i, /\bopen\s+a\s+ticket\b[^.]{0,40}\b(dm|link|form)\b/i],
  },
  {
    id: 'impersonation', severity: 'medium', title: 'Claims to be a bank, brand or official',
    detail: "Anyone can type a company's name. Check by contacting the company yourself, not through this message.",
    patterns: [new RegExp(String.raw`\b(this is|from|on behalf of|dear)\s+(the\s+)?(${BRAND_NAMES})\b`, 'i'), new RegExp(String.raw`\b(${BRAND_NAMES})\s+(support|security|team|alert|service|official|help|customer care)\b`, 'i'), /\bdear\s+(customer|user|client|valued|account holder|member)\b/i, /\byour\s+(bank|account)\s+(has|will|is)\b/i, /\b(official|verified)\s+(team|account|support|admin)\b/i],
  },
  {
    id: 'remote-access', severity: 'high', title: 'Asks you to install an app or share your screen',
    detail: 'Remote-access apps (AnyDesk, TeamViewer) let a stranger control your phone or computer.',
    patterns: [/\b(anydesk|teamviewer|rustdesk|quick\s*support|screen\s*shar(e|ing))\b/i, /\b(install|download)\s+(this|the|our)\s+(app|apk|file|software)\b/i],
  },
]

const NEGATED_SHARE = /\b(do\s+not|don'?t|dont|never|not\s+to)\s+(share|send|give|disclose|tell|forward|reveal)\b/i
const ASKS_FOR_CODE = /\b(send|share|give|tell|read|forward|provide|reply\s+with|type|enter)\b[^.!?\n]{0,40}\b(code|pin|otp|it)\b/gi

/**
 * Banks and apps send "Your OTP is 123456. Do not share it with anyone." That is a code delivery, not a request.
 * It only counts as a notice when it carries a "do not share" warning and never asks you to pass the code on
 * (any un-negated "send/share/give … code" still counts as a request).
 */
export function isOtpNotice(body: string): boolean {
  if (!NEGATED_SHARE.test(body)) return false
  for (const m of body.matchAll(ASKS_FOR_CODE)) {
    const before = body.slice(Math.max(0, (m.index ?? 0) - 12), m.index ?? 0)
    if (!/\b(not|never|n'?t|dont)\s*(to\s*)?$/i.test(before)) return false
  }
  return true
}

export function scanMessage(text: string): ScanResult {
  const f: Finding[] = []
  const body = text.trim()
  if (!body) {
    return buildResult('message', [], { safeSummary: 'Paste a message to check.', advice: ['Copy the text of an SMS, DM or email and paste it here.'] })
  }
  const otpNotice = isOtpNotice(body)
  for (const rule of RULES) {
    if (rule.id === 'otp-request' && otpNotice) {
      f.push({ id: 'otp-notice', severity: 'info', title: 'A normal one-time-code notification', detail: "It tells you a code and warns you not to share it, which is what real banks and apps do. Never read that code out to anyone who calls or messages you." })
      continue
    }
    const hits: string[] = []
    for (const re of rule.patterns) {
      const m = body.match(re)
      if (m) hits.push(m[0].trim())
    }
    if (hits.length) {
      const quoted = [...new Set(hits.map((h) => h.toLowerCase()))].slice(0, 3).map((h) => `"${truncate(h, 40)}"`).join(', ')
      f.push({ id: rule.id, severity: rule.severity, title: rule.title, detail: `${rule.detail} Spotted: ${quoted}.` })
    }
  }
  const secrets = detectSecrets(body)
  if (secrets.looksLikeSeed) {
    f.push({ id: 'contains-seed', severity: 'critical', title: 'This text contains what looks like a wallet recovery phrase', detail: "Never send, paste or screenshot your recovery phrase. If you've shared it, move your funds to a new wallet now." })
  } else if (secrets.looksLikePrivateKey) {
    f.push({ id: 'contains-key', severity: 'high', title: 'This text contains what looks like a private key', detail: "A 64-character code like this may be a wallet private key. Don't share it. (If it's a transaction hash, that's fine.)" })
  }

  const links = extractLinks(body)
  const linkResults = links.slice(0, 10).map((l) => ({ link: l, result: checkLink(l) }))
  for (const { link, result } of linkResults) {
    if (result.verdict === 'safe') continue
    const top = result.findings.find((x) => x.id === 'lookalike') ?? result.findings.find((x) => x.severity !== 'info')
    f.push({
      id: `link:${link}`,
      severity: result.verdict === 'danger' ? 'high' : 'medium',
      title: `Risky link: ${truncate(link, 50)}`,
      detail: top ? `${top.title}. ${top.detail}` : 'This link has warning signs.',
    })
  }
  if (links.length && !linkResults.some((l) => l.result.verdict !== 'safe')) {
    f.push({ id: 'links-ok', severity: 'info', title: `${links.length} link${links.length > 1 ? 's' : ''} checked`, detail: 'No warning signs in the link addresses themselves.' })
  }
  // A link combined with pressure tactics is the classic phishing pattern.
  const pressure = f.filter((x) => ['urgency', 'prize', 'impersonation', 'fake-support'].includes(x.id)).length
  if (links.length && pressure >= 2) {
    f.push({ id: 'phish-combo', severity: 'medium', title: 'Classic phishing pattern', detail: 'Pressure or a too-good offer, plus a link to "fix" it, is exactly how phishing messages are built.' })
  }

  const details: Record<string, string> = { 'Links found': links.length ? links.map((l) => truncate(l, 60)).join('\n') : 'None' }
  return buildResult('message', f, { details })
}

export function messageLinkResults(text: string) {
  return extractLinks(text).slice(0, 10).map((link) => ({ link, result: checkLink(link) }))
}
