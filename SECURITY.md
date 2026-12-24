# Anyway security notes

## Anyway Wallet private key

- Browser wallet key is encrypted on the device before storage. Anyway servers do not receive the private key.
- Reveal needs the warning tick, then passkey where one exists, or the reveal password the user set.
- After reveal: copy, download backup, or hide. It auto-hides after 1 minute.
- Anyone with the private key can take the money. Never paste it into a website, chat, or form. Anyway will never ask for it.
- Screenshots, clipboard history, malware, and a stolen unlocked device can leak the key. Keep backup offline.
- External wallets keep their key in that wallet app. Anyway cannot reveal it.

## Threats

- Fake sites and messages asking for the key or claim link.
- Lost device plus lost backup: wallet cannot be recovered.
- Wrong receiver email: sender can edit, resend, or cancel before claim; old claim link dies.
- Claim link is private. Anyone with it and the email code can claim.
- Live money needs funded sponsor reserve, verified email domain, and dedicated claim vault key before launch.

## Sponsor and escrow

- Sponsor reserve locks XLM so a new receiver can hold USDC. It is locked, not spent.
- Claim escrow key is encrypted server-side. Claim token is hashed at rest.
- Infrastructure fee covers sponsor reserve capital cost and abuse limits. Free allowance is first 20 claimed sends per verified workspace.

## Cash out roadmap

Cash out is inactive and marked Coming soon. Plan: Owllet Pay Nigeria and wider Africa off-ramp, then research other free API off-ramp routes and compare KYC, fees, limits, settlement, refunds, and support before launch.

## API, keys and privacy

- Developer API keys are shown once, stored hashed in Neon, and can be revoked. A wrong or revoked key is rejected on check, record and read calls.
- Listing, creating or revoking keys, and reading or saving developer config, need a wallet signature proof or the 12-hour owner session it mints. Knowing a public address is not enough.
- Send reads are scoped: full details only for the owning API key, owner session, or the claim link token for that one send. Without proof, receiver email and note are masked.
- Recorded sends, claims and returns are verified against Stellar before status changes, so API calls cannot invent money movement.
- Sender edit, resend and cancel need a signed proof naming that exact action and send. Proof signatures are verified against the sender key; expired proofs fail.
- Webhooks to a developer URL are HMAC SHA-256 signed with that developer's secret over the exact raw body and retried. Anyway's internal receiver verifies the signature and rejects bad ones.
- Developer Resend and webhook secrets are encrypted at rest and never returned to the browser. Developer sends use developer config; wallet sends use Anyway product config.
- Basic rate limits cover check, record, claim, OTP, keys and config calls. They are per server instance, not a hard global quota.
- Still open before public launch: Resend bounce and complaint webhooks, monitoring and alerts, privacy and terms pages, support contact and data deletion path, sponsor reserve abuse limits and replenishment alerts.

## Signing safety

- Sends, swaps, claims, make-ready trustline setup, cancel, edit-email, resend, returns and developer approvals all sign in the user's own wallet. Anyway never holds sender secret keys.
- WalletConnect requests deep-link into the chosen wallet app with the request and session, so the approval screen opens. Opening only the app home screen was a bug and is fixed.
- WalletConnect requests expire after 300 seconds (the protocol minimum) and the local signing wait times out after about 175 seconds with a plain message that nothing was sent, instead of waiting forever.
- Every returned signature is checked before use: right network (Test or Live) and valid signature from the connected address. Wrong account or wrong network is rejected and nothing is submitted.
- LOBSTR is mainnet-only, so it is blocked in Test at connect and signing with a plain reason.
- Developer pages never pop a signing request on page open. Approval happens only from a tapped button.
- Claim page sets Test/Live from the claim itself before connecting a wallet, so a live claim cannot sign on testnet by mistake.
- Wallet access is the account: a wallet signature proves ownership, sends are recorded against that wallet address, and no email signup is needed. Email stays optional later for recovery, alerts, billing and support.
