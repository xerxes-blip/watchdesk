---
name: watchdesk-scam-check
description: Use the Watchdesk MCP tools to check Jira or Jira Service Management tickets, pasted messages and links for phishing, scam links, wallet-drain bait, payment-detail fraud and leaked secrets, and to list tickets Watchdesk flagged recently.
license: MIT
---

# Watchdesk scam check

Add the Watchdesk MCP server (`https://mcp.atlassian.com/forge/<appId>`, once a site admin has enabled
external MCP access for the app) to any MCP-compatible agent.

## Tools
- `check-text` (input `text`): returns `verdict` (safe | warn | block), `score` 0-100, `reasons`, `advice`, `links`.
- `check-ticket` (input `issueKey`, e.g. `SUP-42`): same verdict for a whole ticket (summary, description, recent comments), plus `worstPart`.
- `flagged-report` (input `days`, default 7): tickets labelled `watchdesk-block`, `watchdesk-warn` or `watchdesk-secret-exposed`.

## How to use them
1. For a pasted email, chat message or URL, call `check-text` with exactly what the user pasted.
2. For a ticket key, call `check-ticket`. Never guess keys; ask if unsure.
3. For "what happened overnight / while I was away", call `flagged-report` with `days: 1` (overnight) or `7`.

## How to answer
- Lead with **Safe**, **Warn** or **Block** and the score, then up to three reasons, then the next step.
- Never repeat secrets, codes or recovery phrases back. Say "a secret is visible in the ticket; rotate it".
- Never tell the user to open a link that came back warn or block.
- These tools are read-only. Labelling and notes happen only through the Watchdesk Rovo agent inside Jira.
