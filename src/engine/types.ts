export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical'
export type Verdict = 'safe' | 'caution' | 'danger'
export type ScanKind = 'link' | 'message' | 'file' | 'wallet' | 'network'

export interface Finding {
  /** Stable machine id, handy for tests and analytics. */
  id: string
  severity: Severity
  /** Short plain-language headline, e.g. "Pretends to be PayPal". */
  title: string
  /** One or two sentences explaining what it means for a normal person. */
  detail: string
}

export interface ScanResult {
  kind: ScanKind
  verdict: Verdict
  /** 0 (nothing found) to 100 (very likely dangerous). */
  score: number
  /** One sentence used for the headline and the voice alert. */
  summary: string
  findings: Finding[]
  /** What the person should do next, in plain words. */
  advice: string[]
  /** Optional extra structured data shown in the UI (decoded tx, hash, ...). */
  details?: Record<string, string>
}
