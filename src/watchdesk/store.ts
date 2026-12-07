import { kvs } from '@forge/kvs'
import { normalizePolicy } from './policy'
import type { Policy } from './types'

const KEY = 'watchdesk-policy'

export async function getPolicy(): Promise<Policy> {
  return normalizePolicy((await kvs.get(KEY)) as Partial<Policy> | undefined)
}

export async function setPolicy(patch: Partial<Policy>): Promise<Policy> {
  const next = normalizePolicy({ ...(await getPolicy()), ...patch })
  await kvs.set(KEY, next)
  return next
}
