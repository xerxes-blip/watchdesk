import api, { route } from '@forge/api'
import { adfToText, buildVerdictNote, NOTE_MARKER } from './adf'
import { assessParts } from './assess'
import type { Assessment, Policy } from './types'

type Requester = ReturnType<typeof api.asApp>

export const VERDICT_PROPERTY = 'watchdesk.verdict'

export interface TicketText {
  key: string
  summary: string
  parts: { label: string; text: string }[]
  isServiceDesk: boolean
  priorityName?: string
  labels: string[]
  siteHost?: string
  hasWatchdeskNote: boolean
}

async function json<T>(res: Response | { ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }): Promise<T> {
  if (!res.ok) throw new Error(`Jira API ${res.status}: ${(await res.text()).slice(0, 200)}`)
  return (await res.json()) as T
}

/** Read summary, description and the latest comments (skipping Watchdesk's own notes). */
export async function readTicket(req: Requester, issueKeyOrId: string, maxComments = 20): Promise<TicketText> {
  const issue = await json<{ key: string; self?: string; fields: Record<string, any> }>(
    await req.requestJira(route`/rest/api/3/issue/${issueKeyOrId}?fields=summary,description,labels,priority,project`),
  )
  const comments = await json<{ comments: { id: string; body: unknown; author?: { displayName?: string } }[] }>(
    await req.requestJira(route`/rest/api/3/issue/${issueKeyOrId}/comment?maxResults=${maxComments}&orderBy=-created`),
  )
  const commentTexts = comments.comments.map((c) => ({ label: `Comment by ${c.author?.displayName ?? 'someone'}`, text: adfToText(c.body) }))
  const hasWatchdeskNote = commentTexts.some((c) => c.text.startsWith(NOTE_MARKER))
  const parts = [
    { label: 'Summary', text: String(issue.fields.summary ?? '') },
    { label: 'Description', text: adfToText(issue.fields.description) },
    ...commentTexts.filter((c) => !c.text.startsWith(NOTE_MARKER)),
  ]
  const projectTypeKey = issue.fields.project?.projectTypeKey
  return {
    key: issue.key,
    summary: String(issue.fields.summary ?? ''),
    parts,
    isServiceDesk: projectTypeKey === 'service_desk',
    priorityName: issue.fields.priority?.name,
    labels: issue.fields.labels ?? [],
    siteHost: issue.self ? new URL(issue.self).hostname : undefined,
    hasWatchdeskNote,
  }
}

export async function assessTicket(req: Requester, issueKeyOrId: string, policy: Policy) {
  const ticket = await readTicket(req, issueKeyOrId)
  const trusted = ticket.siteHost ? [...policy.trustedDomains, ticket.siteHost] : policy.trustedDomains
  const assessment = assessParts(ticket.parts, { source: 'issue', trustedDomains: trusted })
  return { ticket, assessment }
}

export async function saveVerdict(issueKeyOrId: string, a: Assessment & { worstPart?: string }, mode: 'away' | 'manual' | 'passive') {
  const value = {
    verdict: a.verdict, score: a.score, headline: a.headline, reasons: a.reasons, advice: a.advice,
    labels: a.labels, worstPart: a.worstPart, links: a.links.slice(0, 20), containsSecret: a.containsSecret,
    mode, checkedAt: new Date().toISOString(), engineVersion: a.engineVersion,
  }
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKeyOrId}/properties/${VERDICT_PROPERTY}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  })
  if (!res.ok) throw new Error(`Saving verdict failed: ${res.status}`)
  return value
}

export async function loadVerdict(req: Requester, issueKeyOrId: string) {
  const res = await req.requestJira(route`/rest/api/3/issue/${issueKeyOrId}/properties/${VERDICT_PROPERTY}`)
  if (res.status === 404) return null
  const body = await json<{ value: unknown }>(res)
  return body.value
}

/** Add labels only (never removes anything a human set). */
export async function addLabels(issueKeyOrId: string, labels: string[]) {
  if (!labels.length) return
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKeyOrId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ update: { labels: labels.map((l) => ({ add: l })) } }),
  })
  if (!res.ok) throw new Error(`Adding labels failed: ${res.status}`)
}

export interface PriorityOutcome {
  changed: boolean
  current?: string
  target: string
  /** Plain-English reason when unchanged, for the agent to repeat rather than invent. */
  reason?: string
}

/** Raise priority to the configured name if it exists. Never lowers. */
export async function raisePriority(issueKeyOrId: string, targetName: string, currentName?: string): Promise<PriorityOutcome> {
  const target = targetName
  const current = currentName
  if (current && current.toLowerCase() === target.toLowerCase()) {
    return { changed: false, current, target, reason: `already set to ${current}` }
  }
  const priorities = await json<{ id: string; name: string }[]>(await api.asApp().requestJira(route`/rest/api/3/priority`))
  // Jira returns priorities ordered most important first.
  const targetIdx = priorities.findIndex((p) => p.name.toLowerCase() === target.toLowerCase())
  const currentIdx = current ? priorities.findIndex((p) => p.name.toLowerCase() === current.toLowerCase()) : -1
  if (targetIdx < 0) return { changed: false, current, target, reason: `priority ${target} is not defined on this site` }
  if (currentIdx >= 0 && currentIdx <= targetIdx) {
    const reason = currentIdx === 0
      ? `already at the top rank (${current}); Watchdesk never lowers priority`
      : `already at or above ${target} (${current}); Watchdesk never lowers priority`
    return { changed: false, current, target, reason }
  }
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKeyOrId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { priority: { id: priorities[targetIdx].id } } }),
  })
  if (!res.ok) return { changed: false, current, target, reason: `could not change priority (${res.status})` }
  return { changed: true, current, target }
}

/** Post the verdict as a comment. On JSM projects it is internal (agents only), never sent to the customer. */
export async function postNote(issueKeyOrId: string, a: Assessment, mode: 'away' | 'manual', isServiceDesk: boolean) {
  const body: Record<string, unknown> = { body: buildVerdictNote(a, mode) }
  if (isServiceDesk) body.properties = [{ key: 'sd.public.comment', value: { internal: true } }]
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKeyOrId}/comment`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Posting note failed: ${res.status}`)
}

/** JQL search for tickets Watchdesk has flagged. */
export async function flaggedTickets(req: Requester, days = 7, max = 25) {
  const jql = `labels in (watchdesk-block, watchdesk-warn, watchdesk-secret-exposed) AND updated >= -${Math.max(1, Math.min(90, days))}d ORDER BY updated DESC`
  const res = await req.requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, maxResults: Math.min(50, max), fields: ['summary', 'labels', 'priority', 'status'] }),
  })
  const data = await json<{ issues: { key: string; fields: any }[] }>(res)
  return data.issues.map((i) => ({
    key: i.key,
    summary: i.fields.summary,
    verdict: i.fields.labels?.includes('watchdesk-block') ? 'block' : 'warn',
    secretExposed: i.fields.labels?.includes('watchdesk-secret-exposed') ?? false,
    priority: i.fields.priority?.name,
    status: i.fields.status?.name,
  }))
}
