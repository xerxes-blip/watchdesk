import { kvs } from '@forge/kvs'
import { normalizePolicy } from './policy'
import type { Assessment, Policy, WatchVerdict } from './types'

const KEY = 'watchdesk-policy'
const FLAGGED_KEY = 'watchdesk-flagged'

export async function getPolicy(): Promise<Policy> {
  return normalizePolicy((await kvs.get(KEY)) as Partial<Policy> | undefined)
}

export async function setPolicy(patch: Partial<Policy>): Promise<Policy> {
  const next = normalizePolicy({ ...(await getPolicy()), ...patch })
  await kvs.set(KEY, next)
  return next
}

export interface FlaggedRecord {
  key: string
  verdict: Exclude<WatchVerdict, 'safe'>
  score: number
  summary: string
  at: string
  secretExposed: boolean
  mode?: 'away' | 'manual' | 'passive'
}

/** Best-effort index of tickets Watchdesk has scored as warn or block, including passive (record-only) checks. */
export async function rememberFlagged(issueKey: string, a: Assessment, summary?: string, mode?: FlaggedRecord['mode']): Promise<void> {
  try {
    const cur = (await kvs.get(FLAGGED_KEY)) as { items?: FlaggedRecord[] } | undefined
    let items = Array.isArray(cur?.items) ? cur.items : []
    items = items.filter((i) => i.key !== issueKey)
    if (a.verdict !== 'safe') {
      items.unshift({
        key: issueKey,
        verdict: a.verdict,
        score: a.score,
        summary: (summary || a.headline || issueKey).slice(0, 200),
        at: new Date().toISOString(),
        secretExposed: a.containsSecret,
        mode,
      })
    }
    await kvs.set(FLAGGED_KEY, { items: items.slice(0, 100) })
  } catch {
    // Never fail a triage write because the index could not be updated.
  }
}

export async function listFlagged(days = 7): Promise<FlaggedRecord[]> {
  try {
    const cur = (await kvs.get(FLAGGED_KEY)) as { items?: FlaggedRecord[] } | undefined
    const items = Array.isArray(cur?.items) ? cur.items : []
    const since = Date.now() - Math.max(1, Math.min(90, days)) * 86_400_000
    return items.filter((i) => (Date.parse(i.at) || 0) >= since && (i.verdict === 'warn' || i.verdict === 'block'))
  } catch {
    return []
  }
}
