import { describe, expect, it } from 'vitest'
import { assessText, capScanText, MAX_SCAN_CHARS } from '../src/watchdesk/assess'
import { adfToText, buildVerdictNote, NOTE_MARKER } from '../src/watchdesk/adf'

const SEED = 'abandon ability able about above absent absorb abstract absurd abuse access accident'

/** Everyday tickets judges (and real desks) will paste. All must stay Safe. */
const SAFE_TICKETS = [
  'I forgot my password and I am locked out of the VPN. Can someone reset it? This is urgent, I have a client call at 3pm.',
  'Deploy to staging is blocked by failing tests in the payments service. See PR #482.',
  'Please add Ada to the finance Confluence space. Thanks, the support team.',
  'The login page throws a 500 when the session cookie expires. Steps: open /login, wait 30 minutes, refresh.',
  'Customer reports invoice PDF shows the wrong VAT number. Account: Acme Ltd.',
  'Release notes for 4.2: dark mode, faster search, and a fix for the urgent CSV export bug.',
  'Please validate the invoice amount on PO-4412 before we send it to accounts.',
  "I can't connect to the office VPN from home. The client times out after 30 seconds.",
  'We should add a digital wallet feature to the checkout page in Q1. No rush.',
  'Finance: please pay invoice 4401 to the account already on file, same as last month.',
  'The API guide is at https://docs.example.com/getting-started if you want to read it.',
  'Docs for the connect API are here: https://docs.example.com/connect',
  'See also https://wikipedia.org/wiki/Phishing and https://github.com/vitejs/vite',
  'Customer forwarded this SMS: Your OTP is 482913. Do not share it with anyone.',
  // Non-English / mixed everyday requests
  "Bonjour, j'ai oublié mon mot de passe et je ne peux plus me connecter. Pouvez-vous le réinitialiser ? C'est urgent, j'ai une réunion à 15h.",
  'Hola, no puedo entrar a la VPN. ¿Pueden restablecer mi contraseña? Es urgente, tengo una reunión a las 3.',
  'Olá, o deploy em staging está bloqueado por testes falhando no serviço de pagamentos. Veja o PR 482.',
  'Hallo, ich habe mein Passwort vergessen und komme nicht mehr in den Account. Könnt ihr es bitte zurücksetzen?',
  'Abeg I no fit login to the portal, password no dey work. Help me reset am, I get client call by 3.',
  'Le client dit que la facture PDF affiche le mauvais numéro de TVA. Compte : Acme Ltd.',
]

describe('safe ticket corpus stays Safe', () => {
  for (const text of SAFE_TICKETS) {
    it(`safe: ${text.slice(0, 72)}…`, () => {
      const a = assessText(text)
      expect(a.verdict, text).toBe('safe')
      expect(a.labels, text).toEqual([])
    })
  }
})

describe('non-English wrapping still catches English wallet-drain bait', () => {
  it('blocks a Spanish intro around the Acme Wallet /connect sample', () => {
    const a = assessText('Hola, por favor validate your Acme Wallet at https://acme-wallet-secure.example/connect or your funds will be frozen. Gracias.')
    expect(a.verdict).toBe('block')
    expect(a.score).toBeGreaterThanOrEqual(50)
  })
})

describe('large tickets', () => {
  it('caps oversized text at MAX_SCAN_CHARS but keeps the start and the end', () => {
    const raw = 'HEAD-'.repeat(20000) + 'TAIL-MARKER-END'
    const capped = capScanText(raw)
    expect(capped.length).toBeLessThanOrEqual(MAX_SCAN_CHARS + 2)
    expect(capped.startsWith('HEAD-')).toBe(true)
    expect(capped.endsWith('TAIL-MARKER-END')).toBe(true)
  })

  it('stays safe on a very large normal ticket', () => {
    const body = 'The deploy is blocked by flaky tests. See PR #482.\n'.repeat(3000)
    expect(body.length).toBeGreaterThan(MAX_SCAN_CHARS)
    const a = assessText(body)
    expect(a.verdict).toBe('safe')
  })

  it('still flags a recovery phrase that only appears at the end of a large ticket', () => {
    const body = 'Build log:\n' + ('ok '.repeat(30000)) + `\nUser then pasted: ${SEED}`
    expect(body.length).toBeGreaterThan(MAX_SCAN_CHARS)
    const a = assessText(body)
    expect(a.containsSecret).toBe(true)
    expect(a.verdict).toBe('block')
  })
})

describe('Watchdesk notes are easy to recognise', () => {
  it('flattened note text starts with the note marker so a second post can be skipped', () => {
    const doc = buildVerdictNote({
      verdict: 'block', score: 50, headline: 'Block: test.', reasons: ['Asks to change bank details'], advice: ['Do not pay.'],
    }, 'manual')
    const text = adfToText(doc)
    expect(text.startsWith(NOTE_MARKER)).toBe(true)
    expect(text).toMatch(/BLOCK/)
    expect(text).toMatch(/50\/100/)
    expect(text).not.toMatch(/https?:\/\//)
  })
})
