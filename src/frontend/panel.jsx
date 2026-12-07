import React, { useEffect, useState } from 'react'
import ForgeReconciler, { Box, Button, ButtonGroup, Heading, Inline, List, ListItem, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react'
import { invoke } from '@forge/bridge'

const LOOK = {
  safe: { appearance: 'success', lozenge: 'success', title: 'Safe' },
  warn: { appearance: 'warning', lozenge: 'moved', title: 'Warn' },
  block: { appearance: 'error', lozenge: 'removed', title: 'Block' },
}

function when(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleString()
}

const App = () => {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [actions, setActions] = useState(null)

  const run = async (name) => {
    setBusy(true); setError(null)
    try {
      const r = await invoke(name)
      if (r?.error) setError(r.error)
      else { setData(r.verdict); if (r.actions) setActions(r.actions) }
    } catch (e) {
      setError('Watchdesk could not check this ticket. Try again in a moment.')
    } finally { setBusy(false) }
  }

  useEffect(() => { run('getVerdict') }, [])

  if (!data && !error) return <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>Watchdesk is reading this ticket…</Text></Inline>
  if (error && !data) return <SectionMessage appearance="error" title="Watchdesk"><Text>{error}</Text></SectionMessage>

  const look = LOOK[data.verdict] ?? LOOK.safe
  return (
    <Stack space="space.150">
      <SectionMessage appearance={look.appearance} title={`${look.title} · risk ${data.score}/100`}>
        <Text>{data.headline}</Text>
      </SectionMessage>
      {data.reasons?.length > 0 && (
        <Box>
          <Heading size="xsmall">Why</Heading>
          <List type="unordered">{data.reasons.map((r) => <ListItem key={r}>{r}</ListItem>)}</List>
        </Box>
      )}
      {data.advice?.length > 0 && data.verdict !== 'safe' && (
        <Box>
          <Heading size="xsmall">What to do</Heading>
          <List type="ordered">{data.advice.map((r) => <ListItem key={r}>{r}</ListItem>)}</List>
        </Box>
      )}
      {data.links?.length > 0 && (
        <Box>
          <Heading size="xsmall">Links checked</Heading>
          <Stack space="space.050">
            {data.links.slice(0, 8).map((l) => (
              <Inline key={l.url} space="space.100" alignBlock="center">
                <Lozenge appearance={(LOOK[l.verdict] ?? LOOK.safe).lozenge}>{l.verdict}</Lozenge>
                <Text>{l.url.length > 60 ? l.url.slice(0, 59) + '…' : l.url}</Text>
              </Inline>
            ))}
          </Stack>
        </Box>
      )}
      {data.labels?.length > 0 && (
        <Inline space="space.050">{data.labels.map((l) => <Lozenge key={l}>{l}</Lozenge>)}</Inline>
      )}
      {actions && <Text>{actions.length ? `Done: ${actions.join(', ')}.` : 'Nothing to do: this ticket looks safe.'}</Text>}
      {error && <Text>{error}</Text>}
      <ButtonGroup>
        <Button onClick={() => run('rescan')} isDisabled={busy}>Re-check</Button>
        {data.verdict !== 'safe' && <Button appearance="primary" onClick={() => run('triageNow')} isDisabled={busy}>Triage now</Button>}
      </ButtonGroup>
      <Text>{data.mode === 'away' ? 'Checked while the team was away' : data.mode === 'live' ? 'Checked just now' : 'Checked'} {when(data.checkedAt)}. Watchdesk never deletes tickets or contacts customers.</Text>
    </Stack>
  )
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>)
