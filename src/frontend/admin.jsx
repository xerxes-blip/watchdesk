import React, { useEffect, useState } from 'react'
import ForgeReconciler, { Button, Heading, Label, Lozenge, SectionMessage, Select, Stack, Text, TextArea, Toggle, Inline } from '@forge/react'
import { invoke } from '@forge/bridge'

const App = () => {
  const [state, setState] = useState(null)
  const [msg, setMsg] = useState(null)
  const [domains, setDomains] = useState('')

  useEffect(() => { invoke('getPolicy').then((r) => { setState(r); setDomains(r.policy.trustedDomains.join('\n')) }) }, [])
  if (!state) return <Text>Loading Watchdesk settings…</Text>
  const p = state.policy

  const save = async (patch) => {
    const r = await invoke('setPolicy', patch)
    if (r.error) setMsg({ type: 'error', text: r.error })
    else { setState(r); setMsg({ type: 'success', text: 'Saved.' }) }
  }

  return (
    <Stack space="space.200">
      <Heading size="medium">Watchdesk</Heading>
      <Text>Watchdesk checks new tickets and comments for scam links, phishing, wallet-drain bait, payment-detail fraud and leaked secrets. When the team is away, it labels risky tickets, raises priority on blocks and leaves an internal note. It never deletes tickets or contacts customers. You can also turn away mode on or off from the Watchdesk panel on a ticket, or from Watchdesk under Apps.</Text>
      <Inline space="space.100" alignBlock="center">
        <Text>Status:</Text>
        <Lozenge appearance={state.onWatch ? 'success' : 'default'}>{state.onWatch ? 'On watch' : 'Recording only'}</Lozenge>
      </Inline>
      {msg && <SectionMessage appearance={msg.type}><Text>{msg.text}</Text></SectionMessage>}
      <Inline space="space.100" alignBlock="center">
        <Toggle id="away" isChecked={p.awayMode} onChange={() => save({ awayMode: !p.awayMode })} />
        <Label labelFor="away">Away mode: triage automatically</Label>
      </Inline>
      <Inline space="space.100" alignBlock="center">
        <Toggle id="prio" isChecked={p.raisePriorityOnBlock} onChange={() => save({ raisePriorityOnBlock: !p.raisePriorityOnBlock })} />
        <Label labelFor="prio">Raise priority on Block</Label>
      </Inline>
      <Inline space="space.100" alignBlock="center">
        <Toggle id="note" isChecked={p.postInternalNote} onChange={() => save({ postInternalNote: !p.postInternalNote })} />
        <Label labelFor="note">Leave an internal note with the verdict</Label>
      </Inline>
      <Stack space="space.050">
        <Label labelFor="acton">Act on</Label>
        <Select inputId="acton" value={{ label: p.actOn === 'warn' ? 'Warn and Block' : 'Block only', value: p.actOn }}
          options={[{ label: 'Warn and Block', value: 'warn' }, { label: 'Block only', value: 'block' }]}
          onChange={(o) => save({ actOn: o.value })} />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="domains">Trusted domains (one per line). Your Jira site is always trusted.</Label>
        <TextArea id="domains" value={domains} onChange={(e) => setDomains(e.target.value)} />
        <Button onClick={() => save({ trustedDomains: domains.split(/\s+/).filter(Boolean) })}>Save domains</Button>
      </Stack>
    </Stack>
  )
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>)
