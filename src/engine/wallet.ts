import { checkLink } from './link'
import { buildResult } from './scoring'
import { detectSecrets } from './seed'
import type { Finding, ScanResult } from './types'

export const MAX_UINT256 = (1n << 256n) - 1n
const UNLIMITED_THRESHOLD = 1n << 200n

/** Well-known contracts that commonly receive approvals. Lower-cased. */
export const KNOWN_SPENDERS: Record<string, string> = {
  '0x000000000022d473030f116ddee9f6b43ac78ba3': 'Uniswap Permit2',
  '0x7a250d5630b4cf539739df2c5dacb4c659f2488d': 'Uniswap V2 Router',
  '0xe592427a0aece92de3edee1f18e0157c05861564': 'Uniswap V3 Router',
  '0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45': 'Uniswap SwapRouter02',
  '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': 'Uniswap Universal Router',
  '0x66a9893cc07d91d95644aedd05d03f95e1dba8af': 'Uniswap Universal Router v4',
  '0x1111111254eeb25477b68fb85ed929f73a960582': '1inch Router v5',
  '0x111111125421ca6dc452d289314280a0f8842a65': '1inch Router v6',
  '0xdef1c0ded9bec7f1a1670819833240f027b25eff': '0x Exchange Proxy',
  '0x1e0049783f008a0085193e00003d00cd54003c71': 'OpenSea Seaport Conduit',
  '0x00000000000000adc04c56bf30ac9d3c0aaf14dc': 'OpenSea Seaport 1.5',
  '0x0000000000000068f116a894984e2db1123eb395': 'OpenSea Seaport 1.6',
  '0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2': 'Aave V3 Pool',
  '0xba12222222228d8ba445958a75a0704d566bf2c8': 'Balancer Vault',
}

interface SelectorInfo {
  name: string
  params: ('address' | 'uint256' | 'bool' | 'uint160' | 'uint48' | 'bytes32' | 'uint8')[]
}

export const SELECTORS: Record<string, SelectorInfo> = {
  '0x095ea7b3': { name: 'approve', params: ['address', 'uint256'] },
  '0x39509351': { name: 'increaseAllowance', params: ['address', 'uint256'] },
  '0xa22cb465': { name: 'setApprovalForAll', params: ['address', 'bool'] },
  '0x23b872dd': { name: 'transferFrom', params: ['address', 'address', 'uint256'] },
  '0x42842e0e': { name: 'safeTransferFrom', params: ['address', 'address', 'uint256'] },
  '0xb88d4fde': { name: 'safeTransferFrom', params: ['address', 'address', 'uint256'] },
  '0xa9059cbb': { name: 'transfer', params: ['address', 'uint256'] },
  '0xd505accf': { name: 'permit', params: ['address', 'address', 'uint256', 'uint256', 'uint8', 'bytes32', 'bytes32'] },
  '0x87517c45': { name: 'permit2.approve', params: ['address', 'address', 'uint160', 'uint48'] },
  '0xac9650d8': { name: 'multicall', params: [] },
  '0x5ae401dc': { name: 'multicall', params: [] },
  '0x3593564c': { name: 'execute (Universal Router)', params: [] },
  '0xd0e30db0': { name: 'deposit (wrap)', params: [] },
}

export interface DecodedCall {
  selector: string
  name: string
  args: (string | bigint | boolean)[]
  /** Lower-case hex without 0x (used to look inside multicall bundles). */
  raw?: string
  /** True when the data is shorter than the function needs, or not whole 32-byte words. */
  malformed?: boolean
}

export function decodeCalldata(hex: unknown): DecodedCall | null {
  if (typeof hex !== 'string') return null
  const clean = hex.trim().toLowerCase().replace(/^0x/, '')
  if (!/^[0-9a-f]*$/.test(clean) || clean.length < 8) return null
  const selector = '0x' + clean.slice(0, 8)
  const info = SELECTORS[selector]
  const misaligned = (clean.length - 8) % 64 !== 0
  if (!info) return { selector, name: 'unknown', args: [], raw: clean, malformed: misaligned }
  const body = clean.slice(8)
  const args: (string | bigint | boolean)[] = []
  info.params.forEach((t, i) => {
    const word = body.slice(i * 64, i * 64 + 64)
    if (word.length < 64) return
    if (t === 'address') args.push('0x' + word.slice(24))
    else if (t === 'bool') args.push(BigInt('0x' + word) !== 0n)
    else if (t === 'bytes32') args.push('0x' + word)
    else args.push(BigInt('0x' + word))
  })
  return { selector, name: info.name, args, raw: clean, malformed: misaligned || args.length < info.params.length }
}

const MULTICALL_ARRAY_ARG: Record<string, number> = { '0xac9650d8': 0, '0x5ae401dc': 1 }

/** Inner calls of multicall(bytes[]) / multicall(uint256,bytes[]), so approvals can't hide inside a bundle. */
export function decodeMulticallInner(clean: string): string[] {
  const argIdx = MULTICALL_ARRAY_ARG['0x' + clean.slice(0, 8)]
  if (argIdx === undefined) return []
  const body = clean.slice(8)
  const bytes = body.length / 2
  const word = (byteOff: number): number | null => {
    const w = body.slice(byteOff * 2, byteOff * 2 + 64)
    if (w.length !== 64) return null
    const v = BigInt('0x' + w)
    return v > BigInt(bytes) ? null : Number(v)
  }
  const base = word(argIdx * 32)
  if (base === null) return []
  const n = word(base)
  if (n === null || n > 64) return []
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    const rel = word(base + 32 + 32 * i)
    if (rel === null) break
    const start = base + 32 + rel
    const len = word(start)
    if (len === null) break
    out.push(body.slice((start + 32) * 2, (start + 32 + len) * 2))
  }
  return out
}

export function formatAmount(v: bigint): string {
  if (v === MAX_UINT256) return 'UNLIMITED (max uint256)'
  if (v >= UNLIMITED_THRESHOLD) return 'effectively UNLIMITED'
  const s = v.toString()
  return s.length > 24 ? s.slice(0, 6) + '…e' + (s.length - 1) : s.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function spenderFinding(addr: string | undefined, f: Finding[], what = 'spend your tokens') {
  if (typeof addr !== 'string' || !addr) return
  const known = KNOWN_SPENDERS[addr.toLowerCase()]
  if (known) {
    f.push({ id: 'spender-known', severity: 'info', title: `Spender is ${known}`, detail: 'A well-known contract. Still only approve what you need.' })
  } else {
    f.push({ id: 'spender-unknown', severity: 'medium', title: "We don't recognise who gets permission", detail: `${short(addr)} would be allowed to ${what}. Scam sites use fresh contracts that no one has checked.` })
  }
}

export function short(a?: string) {
  if (typeof a !== 'string' || !a) return '?'
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a
}

const MALFORMED: Finding = { id: 'malformed-data', severity: 'medium', title: 'The transaction data is incomplete or malformed', detail: "Part of the data is missing or cut off, so we can't fully read it. Don't sign until your wallet shows exactly what it does." }

function analyzeDecoded(call: DecodedCall, f: Finding[], details: Record<string, string>, userAddress?: string, depth = 0) {
  details['Action'] = call.name
  details['Function id'] = call.selector
  if (call.malformed) f.push(MALFORMED)
  const [a0, a1, a2] = call.args
  switch (call.name) {
    case 'approve':
    case 'increaseAllowance': {
      const spender = a0 as string
      const amount = a1 as bigint
      details['Spender'] = spender ?? '?'
      details['Amount'] = amount !== undefined ? formatAmount(amount) : '?'
      if (amount !== undefined && amount >= UNLIMITED_THRESHOLD) {
        f.push({ id: 'unlimited-approval', severity: 'high', title: 'Gives UNLIMITED access to this token', detail: 'If you sign, this address can take all of this token from your wallet, now or any time later, without asking again.' })
      } else if (amount === 0n) {
        f.push({ id: 'revoke', severity: 'info', title: 'This removes a permission (amount 0)', detail: 'Setting an allowance to zero is how you revoke access. That is generally safe.' })
        return
      } else {
        f.push({ id: 'approval', severity: 'low', title: 'Lets another address spend some of your tokens', detail: `Limited to ${details['Amount']} (raw token units). Make sure it matches what you're doing.` })
      }
      spenderFinding(spender, f)
      break
    }
    case 'setApprovalForAll': {
      const operator = a0 as string
      details['Operator'] = operator ?? '?'
      details['Approved'] = String(a1)
      if (a1 === true) {
        f.push({ id: 'approval-for-all', severity: 'high', title: 'Hands over ALL your NFTs in this collection', detail: 'This lets the operator move every NFT you own from this collection. Drainers love this request.' })
        spenderFinding(operator, f, 'move all your NFTs')
      } else {
        f.push({ id: 'revoke', severity: 'info', title: 'This removes an NFT permission', detail: 'Setting approval to false revokes access. That is generally safe.' })
      }
      break
    }
    case 'transferFrom':
    case 'safeTransferFrom': {
      details['From'] = (a0 as string) ?? '?'
      details['To'] = (a1 as string) ?? '?'
      details['Amount / token id'] = a2 !== undefined ? formatAmount(a2 as bigint) : '?'
      const mine = userAddress && (a0 as string)?.toLowerCase() === userAddress.toLowerCase()
      f.push({
        id: 'transfer-from',
        severity: mine ? 'high' : 'medium',
        title: mine ? 'Moves assets OUT of your wallet to someone else' : 'Moves tokens or an NFT between addresses',
        detail: `Sends to ${short(a1 as string)}. Only sign if you meant to send this.`,
      })
      break
    }
    case 'transfer': {
      details['To'] = (a0 as string) ?? '?'
      details['Amount'] = a1 !== undefined ? formatAmount(a1 as bigint) : '?'
      f.push({ id: 'transfer', severity: 'low', title: 'Sends tokens from your wallet', detail: `To ${short(a0 as string)}. Double-check the address: copy-paste malware can swap it.` })
      break
    }
    case 'permit': {
      details['Owner'] = (a0 as string) ?? '?'
      details['Spender'] = (a1 as string) ?? '?'
      details['Amount'] = a2 !== undefined ? formatAmount(a2 as bigint) : '?'
      f.push({ id: 'permit', severity: a2 !== undefined && (a2 as bigint) >= UNLIMITED_THRESHOLD ? 'high' : 'medium', title: 'Permit signature: grants spending without a normal approval', detail: 'Signing a permit gives the spender access to your tokens. It looks like "just a signature" but works like an approval.' })
      spenderFinding(a1 as string, f)
      break
    }
    case 'permit2.approve': {
      details['Token'] = (a0 as string) ?? '?'
      details['Spender'] = (a1 as string) ?? '?'
      f.push({ id: 'permit', severity: 'medium', title: 'Permit2 approval', detail: 'Grants a spender access to a token through Uniswap Permit2.' })
      spenderFinding(a1 as string, f)
      break
    }
    case 'unknown':
      f.push({ id: 'unknown-call', severity: 'low', title: "We can't decode this action", detail: 'It is not a common token action. Check the site carefully and use a wallet that simulates transactions.' })
      break
    default: {
      f.push({ id: 'complex-call', severity: 'low', title: `Bundled action: ${call.name}`, detail: 'This bundles several steps together, so we can only partly read it. Rely on your wallet\'s preview too.' })
      // Look inside multicall bundles: a hidden unlimited approval is still an unlimited approval.
      if (call.raw && depth < 3) {
        const steps: string[] = []
        for (const inner of decodeMulticallInner(call.raw).slice(0, 20)) {
          const c = decodeCalldata(inner)
          if (!c) continue
          const sub: Record<string, string> = {}
          analyzeDecoded(c, f, sub, userAddress, depth + 1)
          steps.push(c.name + (sub['Amount'] ? ` (${sub['Amount']})` : ''))
          for (const k of ['Spender', 'Operator', 'To']) if (sub[k] && !details[k]) details[k] = sub[k]
        }
        if (steps.length) details['Bundled steps'] = steps.join('\n')
      }
    }
  }
}

interface TypedData {
  primaryType?: string
  domain?: { name?: string; verifyingContract?: string }
  message?: Record<string, unknown>
}

function analyzeTypedData(td: TypedData, f: Finding[], details: Record<string, string>) {
  const pt = td.primaryType ?? ''
  details['Signature type'] = pt || 'typed data'
  if (td.domain?.name) details['Asks on behalf of'] = td.domain.name
  const msg = td.message ?? {}
  if (/permit/i.test(pt)) {
    // PermitSingle has one `details` object, PermitBatch an array of them: judge by the largest amount.
    const detailList = (Array.isArray(msg.details) ? msg.details : [msg.details ?? msg]) as Record<string, unknown>[]
    const spender = typeof msg.spender === 'string' ? msg.spender : ''
    let amt: bigint | undefined
    for (const d of detailList) {
      const amtRaw = (d && typeof d === 'object' ? d.amount ?? d.value : undefined) ?? msg.value
      try {
        const v = amtRaw !== undefined && amtRaw !== null ? BigInt(String(amtRaw)) : undefined
        if (v !== undefined && (amt === undefined || v > amt)) amt = v
      } catch {
        /* not a number */
      }
    }
    if (spender) details['Spender'] = spender ?? '?'
    if (amt !== undefined) details['Amount'] = formatAmount(amt)
    const unlimited = amt !== undefined && amt >= (1n << 150n)
    f.push({
      id: 'permit',
      severity: unlimited ? 'high' : 'medium',
      title: unlimited ? 'Off-chain permit for UNLIMITED tokens' : 'Off-chain permit: a signature that grants spending',
      detail: 'This is "just a signature" with no gas, but it gives the spender access to your tokens. Gasless signature requests are a favourite drainer trick.',
    })
    if (spender) spenderFinding(spender, f)
  } else if (/order|offer|seaport/i.test(pt) || 'offer' in msg) {
    f.push({ id: 'listing-signature', severity: 'medium', title: 'Signs a marketplace order', detail: 'This can list or sell your NFTs. Make sure the price is what you expect; fake "login" signatures sometimes list NFTs for 0.' })
  } else {
    f.push({ id: 'typed-signature', severity: 'low', title: 'Signature request', detail: 'Read what you are signing in your wallet. Only sign on sites you opened yourself.' })
  }
}

export interface WalletInput {
  request: string
  dappUrl?: string
  userAddress?: string
}

export function checkWallet({ request, dappUrl, userAddress }: WalletInput): ScanResult {
  const f: Finding[] = []
  const details: Record<string, string> = {}
  const text = request.trim()

  const secrets = detectSecrets(text)
  if (secrets.looksLikeSeed) {
    f.push({ id: 'seed-pasted', severity: 'critical', title: 'You pasted what looks like a recovery phrase', detail: 'Never type your recovery phrase into any website, form or chat, including this one. If a site asked for it, it is a scam. We did not store it.' })
  }

  let handled = false
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text)
      const obj = Array.isArray(parsed) ? parsed[0] : parsed.params ? (Array.isArray(parsed.params) ? parsed.params.find((p: unknown) => typeof p === 'object' || (typeof p === 'string' && p.startsWith('{'))) : parsed.params) : parsed
      const tx = typeof obj === 'string' ? JSON.parse(obj) : obj
      if (tx && (tx.primaryType || tx.types)) {
        analyzeTypedData(tx, f, details)
        handled = true
      } else if (tx && typeof tx === 'object' && (typeof tx.data === 'string' || typeof tx.input === 'string')) {
        if (typeof tx.to === 'string') details['Contract'] = tx.to
        const call = decodeCalldata(typeof tx.data === 'string' ? tx.data : tx.input)
        if (call) {
          analyzeDecoded(call, f, details, userAddress)
          handled = true
        } else if (/^(0x)?$/i.test(String(tx.data ?? tx.input).trim())) {
          details['Action'] = 'plain transfer (no contract call)'
          handled = true
        }
      }
      if (tx && typeof tx === 'object' && (typeof tx.value === 'string' || typeof tx.value === 'number') && tx.value !== '0x0' && tx.value !== '0') {
        try {
          const wei = BigInt(tx.value)
          details['Native value (wei)'] = wei.toString()
          if (wei > 0n) f.push({ id: 'sends-native', severity: 'low', title: 'Also sends ETH (or the chain\'s coin)', detail: `${Number(wei) / 1e18} ETH would leave your wallet.` })
        } catch {
          /* ignore */
        }
        handled = true
      }
    } catch {
      /* not JSON - fall through */
    }
  }
  if (!handled) {
    // Case-insensitive (0X…/uppercase hex is still calldata). Skip exact address (42) and hash/key (66) lengths.
    const hexMatch = text.match(/0x[0-9a-f]{8,}/i)
    if (hexMatch && hexMatch[0].length !== 42 && hexMatch[0].length !== 66) {
      const call = decodeCalldata(hexMatch[0])
      if (call) {
        analyzeDecoded(call, f, details, userAddress)
        handled = true
      }
    }
  }
  if (!handled && text && !secrets.looksLikeSeed) {
    // Plain-language description of what a site is asking.
    const t = text.toLowerCase()
    if (/unlimited|max(imum)? (amount|allowance)|infinite/.test(t)) f.push({ id: 'unlimited-approval', severity: 'high', title: 'Mentions an unlimited approval', detail: 'Unlimited approvals let a contract take all of that token at any time.' })
    if (/setapprovalforall|approve all|all (of )?your nfts|access to all/.test(t)) f.push({ id: 'approval-for-all', severity: 'high', title: 'Asks for access to all your NFTs', detail: 'This is how most NFT drains happen.' })
    if (/permit|sign(ature)? (to|for) (claim|verify|login|log in)|gasless/.test(t)) f.push({ id: 'permit', severity: 'medium', title: 'Asks for a signature to "claim" or "verify"', detail: 'Free-claim and verify signatures often hide a permit that grants token access.' })
    if (/\b(claim|airdrop|reward|free mint|eligible)\b/.test(t)) f.push({ id: 'claim-bait', severity: 'medium', title: 'Claim / airdrop bait', detail: 'Unexpected airdrops that need you to sign or approve are the most common wallet-drainer lure.' })
    if (/seed|recovery phrase|private key|secret phrase|import (your )?wallet/.test(t)) f.push({ id: 'seed-request', severity: 'critical', title: 'Asks for your recovery phrase or key', detail: 'No legitimate app ever needs these. It is a scam.' })
    if (/\b(validate|rectify|sync|migrate)\b/.test(t)) f.push({ id: 'fake-fix', severity: 'high', title: '"Validate / sync / rectify your wallet" request', detail: 'There is no such thing as validating or syncing a wallet. These sites steal funds.' })
    if (/eth_sign\b|blind sign|hex message/.test(t)) f.push({ id: 'blind-sign', severity: 'high', title: 'Blind-signing request', detail: 'eth_sign / blind signatures can authorise anything. Reject unless you are an expert.' })
    if (!f.length && !secrets.looksLikePrivateKey) f.push({ id: 'no-decode', severity: 'medium', title: "We couldn't read this request", detail: "We can't vouch for something we can't decode. Paste the raw transaction data (starts with 0x…) or the JSON your wallet shows, or describe what the site is asking." })
  }
  if (secrets.looksLikePrivateKey && !handled) {
    f.push({ id: 'key-pasted', severity: 'high', title: 'This looks like a private key', detail: "Don't share or paste private keys anywhere. (A transaction hash looks similar and is fine to share.)" })
  }

  if (dappUrl?.trim()) {
    const link = checkLink(dappUrl)
    details['dApp site'] = link.details?.['Real destination'] ?? dappUrl
    for (const lf of link.findings) {
      if (lf.severity === 'info') continue
      f.push({ ...lf, id: 'site:' + lf.id, title: `Site: ${lf.title}` })
    }
    if (link.verdict === 'safe') f.push({ id: 'site-ok', severity: 'info', title: 'Site address looks normal', detail: link.summary })
  }

  return buildResult('wallet', f, {
    safeSummary: text ? "Looks OK: we didn't find drainer warning signs in this request." : 'Paste a transaction to check.',
    details,
  })
}
