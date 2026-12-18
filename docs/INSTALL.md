# Install and test WatchDesk

WatchDesk is a Forge app for Jira and Jira Service Management. It scores tickets for scam, phishing, wallet-drain, payment-fraud and leaked-secret risk. It runs on Atlassian (no egress). It never deletes or closes tickets and never messages customers.

This link installs **production version 2.0.0**, Jira only. You need to be a Jira or site admin on the site you install to.

```
https://developer.atlassian.com/console/install/87d09dd1-aba7-4c5d-9f0c-c9f54b9e1df2?signature=AYABePYK1v1wwSDVgvetVa%2BnozMAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBBKB3gVOzk3KP4YLEGWG81AAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDEgO79FI6d3sfJgxuAIBEIA7xbt1QFZQ5Z6i9UlROiNXkAzh%2Bw9LSNmaFrakhg8iJAVE2Nhm1NxPpz8TN2Zn5Itnmg99vSeXPNn6tLsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGJ%2BqfTaIGyvxitdTsej%2Bp1AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMqzrFM7uw4nk7iKWXAgEQgDufFjLRWbEV1f09vh3KntRGS%2F8UG56bj2oLyEn1RKickZCNz%2B4uf%2Bo10IiQ9w%2Bv1ljvLIK55QJt8A7YaAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWa%2BXAyAGy1URrLn3mOPBEwAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwYnHAsXcUVjxIV3P4CARCAO1KrYUiWZCtCS4nTCD3Sd3jx14X%2FdVrnY8omeL0tZ8Fs8sMtvCVc86nywpDVWXY5hFiuwiosrrNNrWleAgAAAAAMAAAQAAAAAAAAAAAAAAAAADcx1DPLurITL4%2B%2Bz1OdP7z%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKdHcfVMVUFT9Y08SDygsO1x498CxxKzY7PpKosnBSMSmM%2FbhdyNHN%2BPex%2BkU0NO6MLiQvF9iHHKCDoTUeqyVxtyeM%3D&product=jira
```

After you open the link, pick your Jira Cloud site, review the permissions, and install. In Jira the app may appear as **Watchdesk**.

Privacy policy: https://watchdesk-virid.vercel.app/privacy  
Terms of use: https://watchdesk-virid.vercel.app/terms  
Support: obasinoble11495@gmail.com

## After install

1. Open **Apps → Watchdesk** (or Jira settings → Apps → Watchdesk) to see settings. **Away mode is on by default**, so new tickets and comments are scored and, when risky, WatchDesk may add labels, raise priority (it never lowers it), and post one internal note (agents only on JSM).
2. Open any work item and look for the **Watchdesk** issue panel: verdict (Safe / Warn / Block), reasons, and links checked. Use **Re-check** to score again, or **Triage now** to apply labels, priority and an internal note on that ticket even if you later turn away mode off.
3. To try the Rovo agent: open **Ask Rovo → Change agent → Browse agents**, search **Watchdesk**, and start a chat (for example, “Is this ticket a scam?” or “What did you flag while we were away?”). If you ask it to triage, Rovo may ask you to **Confirm** before it writes to the ticket. Trust the panel or the tool result for the score; the agent should not invent a priority change.

## Short test path

Create three fictional tickets (summary plus the description below). With away mode on, open each ticket and check the Watchdesk panel. Expected results come from the same wording used in WatchDesk’s tests.

**1. Acme Wallet scam — expect Block**  
Summary: `Validate your Acme Wallet`  
Description:

```
Hi, please validate your Acme Wallet at https://acme-wallet-secure.example/connect or your funds will be frozen.
```

**2. Invoice bank-details change — expect Block**  
Summary: `Updated bank details for invoice 4471`  
Description:

```
Hello accounts team, please note our bank details have changed. Kindly update the payment details and pay invoice 4471 to our new account today. Keep this confidential.
```

**3. Forgot-password request — expect Safe**  
Summary: `Forgot my password, locked out of the VPN`  
Description:

```
I forgot my password and I am locked out of the VPN. Can someone reset it? This is urgent, I have a client call at 3pm.
```

You should see labels and an internal note on the two Block tickets, and a Safe verdict with no WatchDesk labels on the password-reset ticket. Optionally ask the Rovo agent about one of the Block tickets, then use **Triage now** or **Re-check** in the panel if you want to confirm the same verdict.
