# WatchDesk

**A Rovo agent that keeps watch on your Jira and Jira Service Management queue while your team is away.**

Watchdesk reads every new ticket and comment and flags the things that get support and software teams
hacked: phishing and lookalike links, fake "support" moving people to Telegram, requests for passwords,
one-time codes or recovery phrases, wallet-drain bait ("connect your wallet", "sign to claim", unlimited
approvals), invoice and bank-detail fraud, MFA push-approval requests, and API keys or private keys pasted
into tickets.

Each ticket gets a plain-English verdict: **Safe**, **Warn** or **Block**, with reasons and what to do.
In **away mode** (or quiet hours) Watchdesk also triages: it adds `watchdesk-*` labels, raises priority on
Block, and leaves one internal note (agents only on JSM). It never deletes, closes or replies to customers.

Built for Atlassian Codegeist 2026 on Forge. Detection engine ported from STANDBY (offline, no external calls).

## Forge modules
| Module | What it does |
| --- | --- |
| `trigger` (`avi:jira:created:issue`, `avi:jira:commented:issue`) | Checks new tickets and comments; acts when on watch |
| `jira:issuePanel` (UI Kit) | Verdict, reasons, links checked, Re-check and Triage now |
| `jira:adminPage` (UI Kit) | Away mode, act on Warn or Block, raise priority, trusted domains |
| `rovo:agent` Watchdesk | Chat: "Is this ticket a scam?", "What did you flag while we were away?" |
| `action` x5 | check-ticket, check-text, triage-ticket, flagged-report, set-away-mode |
| `rovo:mcp` | Exposes the read-only checks to Rovo Studio agents and MCP clients |

Data stays in Atlassian: verdicts are stored as an issue property (`watchdesk.verdict`) and settings in
Forge KVS. No egress, no third-party services, no LLM calls of its own.

## Install and try it
Judges and testers: see [Install and test WatchDesk](../docs/INSTALL.md) for the production install link, a short test path, and how to open the panel and the Rovo agent.

## Develop
```bash
npm install
npm test            # detection unit tests (vitest)
npm run typecheck
node ../tools/offline-lint.cjs   # manifest validation + client-side Forge lint, no login needed
# after `forge login`:
forge register && forge deploy && forge install --site <your-site>.atlassian.net --product jira
```

## Vendor and privacy
The app is published by **WatchDesk**. Privacy policy: https://watchdesk-virid.vercel.app/privacy
Terms of use: https://watchdesk-virid.vercel.app/terms
Contact: obasinoble11495@gmail.com

## License
MIT
