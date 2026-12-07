import api, { route } from '@forge/api'
import Resolver from '@forge/resolver'
import { assessText } from './watchdesk/assess'
import { addLabels, assessTicket, flaggedTickets, loadVerdict, postNote, raisePriority, saveVerdict } from './watchdesk/jira'
import { isOnWatch, shouldAct } from './watchdesk/policy'
import { getPolicy, setPolicy } from './watchdesk/store'
import type { Policy } from './watchdesk/types'

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/

/** Never trust an LLM-extracted key blindly: validate it, else fall back to the page the user is on. */
function pickIssueKey(payload: any): string | null {
  const fromInput = typeof payload?.issueKey === 'string' ? payload.issueKey.trim().toUpperCase() : ''
  if (ISSUE_KEY.test(fromInput)) return fromInput
  const ctx = payload?.context?.jira
  if (ctx?.issueKey && ISSUE_KEY.test(String(ctx.issueKey))) return String(ctx.issueKey)
  if (ctx?.issueId) return String(ctx.issueId)
  return null
}

async function isJiraAdmin(): Promise<boolean> {
  const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`)
  if (!res.ok) return false
  const data = (await res.json()) as any
  return Boolean(data?.permissions?.ADMINISTER?.havePermission)
}

/** Core triage. Writes only labels, an issue property, priority (up only) and one internal note. */
async function triage(issueKeyOrId: string, mode: 'away' | 'manual' | 'passive', requester = api.asApp()) {
  const policy = await getPolicy()
  const { ticket, assessment } = await assessTicket(requester, issueKeyOrId, policy)
  await saveVerdict(ticket.key, assessment, mode)
  const actions: string[] = []
  if (mode !== 'passive' && shouldAct(assessment.verdict, policy)) {
    const newLabels = assessment.labels.filter((l) => !ticket.labels.includes(l))
    if (newLabels.length) { await addLabels(ticket.key, newLabels); actions.push(`added labels ${newLabels.join(', ')}`) }
    if (assessment.verdict === 'block' && policy.raisePriorityOnBlock) {
      if (await raisePriority(ticket.key, policy.blockPriorityName, ticket.priorityName)) actions.push(`raised priority to ${policy.blockPriorityName}`)
    }
    if (policy.postInternalNote) {
      await postNote(ticket.key, assessment, mode === 'away' ? 'away' : 'manual', ticket.isServiceDesk)
      actions.push(ticket.isServiceDesk ? 'posted an internal note (agents only)' : 'posted a note')
    }
  }
  return { issueKey: ticket.key, assessment, actions }
}

// ---------- Triggers ----------

export async function onIssueEvent(event: any) {
  const id = event?.issue?.id ?? event?.issue?.key
  if (!id) return
  const policy = await getPolicy()
  const mode = isOnWatch(policy) ? 'away' : 'passive'
  try {
    const r = await triage(String(id), mode)
    console.log(`watchdesk ${event.eventType} ${r.issueKey} ${r.assessment.verdict} ${r.assessment.score} [${r.actions.join('; ')}]`)
  } catch (e) {
    console.error('watchdesk trigger failed', (e as Error).message)
  }
}

// ---------- Issue panel + admin page resolver ----------

const resolver = new Resolver()

resolver.define('getVerdict', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key
  if (!issueKey) return { error: 'No issue in context' }
  const saved = await loadVerdict(api.asUser(), issueKey)
  if (saved) return { verdict: saved }
  const policy = await getPolicy()
  const { assessment } = await assessTicket(api.asUser(), issueKey, policy)
  return { verdict: { ...assessment, mode: 'live', checkedAt: new Date().toISOString() } }
})

resolver.define('rescan', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key
  if (!issueKey) return { error: 'No issue in context' }
  // Read as the user first so nobody can scan a ticket they can't see.
  const policy = await getPolicy()
  await assessTicket(api.asUser(), issueKey, policy)
  const r = await triage(issueKey, 'passive')
  return { verdict: await loadVerdict(api.asUser(), r.issueKey) }
})

resolver.define('triageNow', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key
  if (!issueKey) return { error: 'No issue in context' }
  const policy = await getPolicy()
  await assessTicket(api.asUser(), issueKey, policy)
  const r = await triage(issueKey, 'manual')
  return { verdict: await loadVerdict(api.asUser(), r.issueKey), actions: r.actions }
})

resolver.define('getPolicy', async () => ({ policy: await getPolicy(), onWatch: isOnWatch(await getPolicy()) }))

resolver.define('setPolicy', async ({ payload }) => {
  if (!(await isJiraAdmin())) return { error: 'Only Jira admins can change Watchdesk settings.' }
  const policy = await setPolicy(payload as Partial<Policy>)
  return { policy, onWatch: isOnWatch(policy) }
})

export const resolverHandler = resolver.getDefinitions()

// ---------- Rovo actions (also exposed as MCP tools) ----------

export async function checkText(payload: any) {
  const text = typeof payload?.text === 'string' ? payload.text : ''
  const policy = await getPolicy()
  const a = assessText(text, { source: 'text', trustedDomains: policy.trustedDomains })
  return { verdict: a.verdict, score: a.score, headline: a.headline, reasons: a.reasons, advice: a.advice, links: a.links, containsSecret: a.containsSecret }
}

export async function checkTicket(payload: any) {
  const key = pickIssueKey(payload)
  if (!key) return { error: 'Tell me which ticket (for example SUP-42), or open the ticket and ask again.' }
  const policy = await getPolicy()
  const { ticket, assessment: a } = await assessTicket(api.asUser(), key, policy)
  return { issueKey: ticket.key, summary: ticket.summary, verdict: a.verdict, score: a.score, headline: a.headline, reasons: a.reasons, advice: a.advice, worstPart: a.worstPart, suggestedLabels: a.labels, containsSecret: a.containsSecret }
}

export async function triageTicket(payload: any) {
  const key = pickIssueKey(payload)
  if (!key) return { error: 'Tell me which ticket to triage.' }
  const policy = await getPolicy()
  await assessTicket(api.asUser(), key, policy) // permission check: the user must be able to read it
  const r = await triage(key, 'manual')
  return { issueKey: r.issueKey, verdict: r.assessment.verdict, headline: r.assessment.headline, reasons: r.assessment.reasons, actionsTaken: r.actions.length ? r.actions : ['nothing to do: ticket looks safe'] }
}

export async function flaggedReport(payload: any) {
  const days = Number.isFinite(Number(payload?.days)) ? Number(payload.days) : 7
  const items = await flaggedTickets(api.asUser(), days)
  return { days, count: items.length, blocked: items.filter((i) => i.verdict === 'block').length, items }
}

export async function setAwayMode(payload: any) {
  if (!(await isJiraAdmin())) return { error: 'Only Jira admins can turn away mode on or off.' }
  const on = payload?.on === true || payload?.on === 'true'
  const policy = await setPolicy({ awayMode: on })
  return { awayMode: policy.awayMode, message: on ? 'Watchdesk is on watch: new tickets and comments will be triaged automatically.' : 'Away mode is off: Watchdesk will only record verdicts.' }
}
