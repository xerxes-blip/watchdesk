import type { Policy } from './types'

export const DEFAULT_POLICY: Policy = {
  // The site's own host is added at runtime. Keep this list short: every entry is a blind spot.
  trustedDomains: ['atlassian.com'],
  // Fresh installs start on watch so new tickets are triaged until an admin turns this off.
  awayMode: true,
  raisePriorityOnBlock: true,
  blockPriorityName: 'Highest',
  postInternalNote: true,
  actOn: 'warn',
}

/** Merge stored policy with defaults and clean user input. */
export function normalizePolicy(input: Partial<Policy> | undefined | null): Policy {
  const p = { ...DEFAULT_POLICY, ...(input ?? {}) }
  p.trustedDomains = [...new Set((p.trustedDomains ?? []).map((d) => String(d).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)))].slice(0, 100)
  if (p.actOn !== 'warn' && p.actOn !== 'block') p.actOn = 'warn'
  if (p.quietHours) {
    const { start, end, utcOffsetMinutes } = p.quietHours
    const ok = [start, end].every((h) => Number.isInteger(h) && h >= 0 && h <= 23) && Number.isFinite(utcOffsetMinutes)
    if (!ok) delete p.quietHours
  }
  return p
}

/** Is Watchdesk "on watch" right now (away mode, or inside quiet hours)? */
export function isOnWatch(policy: Policy, now: Date = new Date()): boolean {
  if (policy.awayMode) return true
  const q = policy.quietHours
  if (!q) return false
  const local = new Date(now.getTime() + q.utcOffsetMinutes * 60_000)
  const h = local.getUTCHours()
  return q.start <= q.end ? h >= q.start && h < q.end : h >= q.start || h < q.end
}

export function shouldAct(verdict: 'safe' | 'warn' | 'block', policy: Policy): boolean {
  if (verdict === 'safe') return false
  return policy.actOn === 'warn' ? true : verdict === 'block'
}
