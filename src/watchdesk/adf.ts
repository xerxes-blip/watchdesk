/** Minimal Atlassian Document Format helpers (no dependencies, safe to unit test). */
export interface AdfNode {
  type: string
  text?: string
  content?: AdfNode[]
  attrs?: Record<string, unknown>
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  version?: number
}

const BLOCKS = new Set(['paragraph', 'heading', 'blockquote', 'listItem', 'codeBlock', 'panel', 'tableRow', 'mediaSingle', 'rule'])

/** Flatten ADF (or a plain string) to text. Link hrefs are kept so hidden phishing URLs behind nice text get scanned. */
export function adfToText(doc: unknown): string {
  if (doc == null) return ''
  if (typeof doc === 'string') return doc
  const out: string[] = []
  const walk = (n: AdfNode) => {
    if (!n || typeof n !== 'object') return
    if (n.type === 'text' && typeof n.text === 'string') {
      out.push(n.text)
      for (const m of n.marks ?? []) {
        const href = m.type === 'link' ? m.attrs?.href : undefined
        if (typeof href === 'string' && !n.text.includes(href)) out.push(` (${href})`)
      }
    } else if (n.type === 'hardBreak') {
      out.push('\n')
    } else if (n.type === 'inlineCard' || n.type === 'blockCard' || n.type === 'embedCard') {
      const url = n.attrs?.url
      if (typeof url === 'string') out.push(` ${url} `)
    } else if (n.type === 'mention') {
      const t = n.attrs?.text
      if (typeof t === 'string') out.push(t)
    }
    for (const c of n.content ?? []) walk(c)
    if (BLOCKS.has(n.type)) out.push('\n')
  }
  walk(doc as AdfNode)
  return out.join('').replace(/\n{3,}/g, '\n\n').trim()
}

const p = (...content: AdfNode[]): AdfNode => ({ type: 'paragraph', content })
const t = (text: string, strong = false): AdfNode => (strong ? { type: 'text', text, marks: [{ type: 'strong' }] } : { type: 'text', text })

export function verdictPanelType(v: 'safe' | 'warn' | 'block'): 'success' | 'warning' | 'error' {
  return v === 'block' ? 'error' : v === 'warn' ? 'warning' : 'success'
}

/** Internal note Watchdesk posts. Plain English, no links (so the note itself can't be used to phish). */
export function buildVerdictNote(a: { verdict: 'safe' | 'warn' | 'block'; headline: string; reasons: string[]; advice: string[]; score: number }, mode: 'away' | 'manual'): AdfNode {
  const items = (xs: string[]): AdfNode => ({ type: 'bulletList', content: xs.map((x) => ({ type: 'listItem', content: [p(t(x))] })) })
  const content: AdfNode[] = [
    p(t(`Watchdesk ${a.verdict.toUpperCase()}`, true), t(` (risk ${a.score}/100)`)),
    p(t(a.headline)),
  ]
  if (a.reasons.length) content.push(p(t('Why:', true)), items(a.reasons))
  if (a.advice.length) content.push(p(t('What to do:', true)), items(a.advice))
  content.push(p(t(mode === 'away'
    ? 'Posted automatically while the team is away. Watchdesk never deletes tickets or contacts customers; a human makes the final call.'
    : 'Requested by a teammate. Watchdesk never deletes tickets or contacts customers; a human makes the final call.')))
  return { type: 'doc', version: 1, content: [{ type: 'panel', attrs: { panelType: verdictPanelType(a.verdict) }, content }] }
}

export const NOTE_MARKER = 'Watchdesk '
