export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
    }
    prev = cur
  }
  return prev[b.length]
}

/** RFC 3492 punycode decoder for a single label (without the "xn--" prefix). */
export function punycodeDecode(input: string): string {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700
  let n = 128, i = 0, bias = 72
  const output: number[] = []
  let basic = input.lastIndexOf('-')
  if (basic < 0) basic = 0
  for (let j = 0; j < basic; j++) output.push(input.charCodeAt(j))
  const adapt = (delta: number, numPoints: number, first: boolean) => {
    delta = first ? Math.floor(delta / damp) : delta >> 1
    delta += Math.floor(delta / numPoints)
    let k = 0
    while (delta > ((base - tMin) * tMax) >> 1) {
      delta = Math.floor(delta / (base - tMin))
      k += base
    }
    return Math.floor(k + ((base - tMin + 1) * delta) / (delta + skew))
  }
  const digit = (cp: number) =>
    cp - 48 < 10 ? cp - 22 : cp - 65 < 26 ? cp - 65 : cp - 97 < 26 ? cp - 97 : base
  for (let idx = basic > 0 ? basic + 1 : 0; idx < input.length; ) {
    const oldi = i
    for (let w = 1, k = base; ; k += base) {
      if (idx >= input.length) throw new Error('bad punycode')
      const d = digit(input.charCodeAt(idx++))
      if (d >= base) throw new Error('bad punycode')
      i += d * w
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias
      if (d < t) break
      w *= base - t
    }
    const len = output.length + 1
    bias = adapt(i - oldi, len, oldi === 0)
    n += Math.floor(i / len)
    i %= len
    output.splice(i++, 0, n)
  }
  return String.fromCodePoint(...output)
}

export function decodeHostname(host: string): string {
  return host
    .split('.')
    .map((l) => {
      if (!l.startsWith('xn--')) return l
      try {
        return punycodeDecode(l.slice(4))
      } catch {
        return l
      }
    })
    .join('.')
}

/** Characters from other scripts that look like latin letters. */
const CONFUSABLES: Record<string, string> = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ɡ: 'g',
  һ: 'h', ӏ: 'l', ո: 'n', ս: 'u', ԝ: 'w', ʏ: 'y', ᴠ: 'v', ν: 'v', ο: 'o', α: 'a', ρ: 'p', τ: 't',
  κ: 'k', ι: 'i', ε: 'e', η: 'n', μ: 'u', β: 'b', ɑ: 'a', ɩ: 'l', ı: 'i', ꞁ: 'l', 'ⅼ': 'l',
  à: 'a', á: 'a', â: 'a', ä: 'a', ã: 'a', å: 'a', è: 'e', é: 'e', ê: 'e', ë: 'e', ì: 'i', í: 'i',
  î: 'i', ï: 'i', ò: 'o', ó: 'o', ô: 'o', ö: 'o', õ: 'o', ù: 'u', ú: 'u', û: 'u', ü: 'u', ñ: 'n',
  ç: 'c', ý: 'y', ÿ: 'y', ł: 'l', ș: 's', ş: 's', ţ: 't', ț: 't',
}

/** Map lookalike unicode letters to their latin skeleton. */
export function unicodeSkeleton(s: string): string {
  return [...s.normalize('NFKC').toLowerCase()].map((c) => CONFUSABLES[c] ?? c).join('')
}

/** Map common digit/letter swaps used in typosquats (paypa1, g00gle, rn->m). */
export function asciiSkeleton(s: string): string {
  return s
    .toLowerCase()
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/0/g, 'o')
    .replace(/[1|!]/g, 'l')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
}

export function hasNonAscii(s: string): boolean {
  // eslint-disable-next-line no-control-regex
  return /[^\x00-\x7f]/.test(s)
}

export function truncate(s: string, n = 80): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}
