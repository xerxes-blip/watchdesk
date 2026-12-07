import { BIP39_WORDS } from './bip39'

export interface SeedDetection {
  looksLikeSeed: boolean
  /** Longest run of consecutive BIP39 words. */
  run: number
  looksLikePrivateKey: boolean
}

const VALID_LENGTHS = [12, 15, 18, 21, 24]

/**
 * Detect wallet recovery phrases (12-24 BIP39 words in a row) and raw private keys.
 * Common English words are in the BIP39 list too, so we need a long unbroken run.
 */
export function detectSecrets(text: string): SeedDetection {
  const tokens = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  let run = 0
  let best = 0
  for (const t of tokens) {
    if (BIP39_WORDS.has(t)) {
      run++
      best = Math.max(best, run)
    } else {
      run = 0
    }
  }
  // A short paste that is *only* BIP39 words in a standard length is a phrase even if numbered ("1. word").
  const words = tokens.filter((t) => !/^\d+$/.test(t))
  const allBip = words.length > 0 && words.every((w) => BIP39_WORDS.has(w))
  const looksLikeSeed = best >= 12 || (allBip && VALID_LENGTHS.includes(words.length))
  const looksLikePrivateKey = /(^|[^0-9a-fx])(0x)?[0-9a-f]{64}($|[^0-9a-f])/i.test(text.trim()) && !/0x[0-9a-f]{8}[0-9a-f]{64,}/i.test(text)
  return { looksLikeSeed, run: Math.max(best, allBip ? words.length : 0), looksLikePrivateKey }
}

/** Replace anything that looks like a seed phrase or key before storing it anywhere. */
export function redactSecrets(text: string): string {
  const d = detectSecrets(text)
  if (d.looksLikeSeed) return '[hidden: looked like a recovery phrase]'
  return text.replace(/(0x)?[0-9a-f]{64}(?![0-9a-f])/gi, '[hidden key]')
}
