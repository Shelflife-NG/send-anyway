# Anyway

**Send USDC or XLM by email, even when the recipient doesn't have a Stellar wallet.**

Anyway is Stellar payment infrastructure for wallets, payroll, remittance, marketplaces and creator platforms. Instead of asking recipients to configure a wallet and USDC trustline before receiving money, an integration can reserve a payment, send a private claim link and track settlement through signed webhooks.

- Live product: https://anyway.treshtech.dev
- Wallet: https://anyway.treshtech.dev/wallet
- Developer dashboard: https://anyway.treshtech.dev/developers
- API and SDK: https://anyway.treshtech.dev/docs
- [Submission and evidence](SUBMISSION.md) · [Security](SECURITY.md) · [Remaining work](WHATS-LEFT.md)

## Run and test

Node.js 26 (CI uses Node 26) and npm are required.

```bash
npm ci
npm run dev
# http://localhost:3210

npm run lint
npm test
npm run build
```

Use Test mode for disposable test assets. The local file store supports development without a database; production uses Neon Postgres. Configure the test issuer, email delivery and independent Testnet authority using the environment names in `.env.example` and [authority deployment guide](services/email-authority/DEPLOYMENT.md). Never paste live keys into local development. A local environment without the required authority and email credentials cannot reproduce real inbox delivery.

For local HTTP and browser QA:
```bash
node scripts/api-qa.mjs
npx playwright-core install chromium
ANYWAY_LOCAL_QA=1 npx next start -H 127.0.0.1 -p 3211
# second terminal:
QA_BASE_URL=http://127.0.0.1:3211 node scripts/browser-qa.mjs
QA_BASE_URL=http://127.0.0.1:3211 node scripts/receipt-qa.mjs
```

The browser suite uses isolated fixtures; it never broadcasts real funds. The separate [USDC activation ledger test](scripts/usdc-activation-testnet-qa.mjs) uses disposable Stellar Testnet accounts and its own test issuer. CI runs lint, unit tests, production build, repeatable SQL checks, API and browser QA, dependency audit and the real Testnet activation ledger test.

## Payment flow

1. Select Live (Stellar Mainnet, Circle USDC/XLM) or Test mode (Stellar Testnet, valueless test assets). Choose an email or Stellar wallet address.
2. Review the amount, fee and any required reserve. The sender's own wallet signs. Direct payments go immediately to eligible addresses; email payments create an on-chain waiting balance.
3. The recipient opens a private link, verifies their email and creates or connects a wallet, or provides a ready wallet address. For new email USDC transfers the sender-funded allowance enables the account/trustline during claim. XLM claims can create an account if the amount meets the current minimum reserve.
4. The independent claim authority verifies and settles. The full USDC amount reaches the recipient; unused allowance is refunded to the original sender atomically.
5. Activity and receipts distinguish waiting, verified delivery, expiry and return. If the claim expires, the sender can reclaim both unclaimed balances with wallet approval. No early cancellation or recipient editing.

### Fees and reserves

At a Stellar base reserve of 0.5 XLM, new email USDC transfers quote **1.50007 XLM**: up to 1.5 XLM for wallet activation and USDC trustline, and a 0.00007 XLM maximum claim fee allowance. The separate two-operation send normally costs 0.00002 XLM at the minimum fee. Two claimable balances temporarily lock 2 XLM of the sender's existing balance until claim/reclaim; this is not a fee.

| Receiving wallet | Reserve used | Claim fee | Refund to sender |
|---|---:|---:|---:|
| New wallet | 1.5 XLM | 0.00006 XLM | 0.00001 XLM |
| Active, USDC-ready | 0 XLM | 0.00004 XLM | 1.50003 XLM |
| Active, missing trustline, no spare XLM | 0.5 XLM | 0.00006 XLM | 1.00001 XLM |

Exact reserve and fees depend on the network and the receiving wallet. Locked reserve belongs to the recipient, not Anyway. No platform-funded Mainnet wallet sponsorship is required by the managed email USDC flow. Congestion can delay settlement rather than silently increase the signed fee. Expired funds and the full allowance are reclaimable by the sender; the return has a separate network fee. See the [fee guide](https://anyway.treshtech.dev/blog/network-fees).

## Developer integration

The TypeScript SDK is [lib/sdk.ts](lib/sdk.ts). API keys must remain on the integration backend.

| Endpoint | Purpose |
|---|---|
| `POST /api/check` | Destination readiness and route |
| `POST /api/transfer-intents` | Reserve email claim, bind signed XDR, recover exact hash |
| `POST /api/sends` | Record a wallet-signed, chain-verified transfer |
| `GET /api/sends`, `GET /api/sends/:id` | Scoped transfer status |
| `POST /api/claim` | Recipient verification and settlement |
| `GET /api/receipt/:id` | Public, chain-verified receipt with masked contact details |

For managed email, reserve first. Build the signed deposit with the quoted memo and claim predicates, including the second XLM balance when an activation quote is returned. Persist the private recovery capability and claim token before broadcasting. Recover the exact original hash; a network timeout does not mean a transaction failed. SDK examples are at [/docs](https://anyway.treshtech.dev/docs).

Signed webhooks: `send.waiting`, `send.landed`, `send.claimed`, `send.returned`. Verify HMAC-SHA256 over the raw request body and deduplicate event IDs. Failed deliveries retry without changing their event IDs.

## Architecture and deployment

- `app/`: Next.js wallet, public claims and receipts, developer dashboard, API.
- `lib/`: Stellar verification, typed SDK, encrypted transfer journal, rate limits, API keys, fee arithmetic and server-side persistence.
- `db/`: Postgres schema and additive migrations.
- `services/email-authority/`: independent Cloudflare Worker verifies exact deposits and recipient approval, performs OTP delivery and authorizes constrained settlement with its external signer. Mainnet and Testnet have isolated authority credentials and databases.
- `services/jobs-runner/`: authenticated scheduler for reconciliation and webhook retry.
- `scripts/`, `lib/*.test.mjs`: reproducible test evidence and fixtures.

The production app runs on Vercel from `main`. Production authority rollout is separate; see authority and jobs-runner deployment guides. Secrets live in Vercel/Cloudflare bindings, not the repository. Existing settlement records remain recoverable when new transfers are paused.

## Current scope

Public Mainnet and Testnet email transfers are enabled. Actual Testnet ledger tests cover new, existing and partially ready USDC wallets, atomic refunds, and expired balances. Mainnet XLM settlement has been tested; Mainnet USDC activation quote has been verified, but a new real-money USDC settlement test still requires owner approval. Resend and SendPulse are configured; actual delivery and provider reliability are distinct from configuration. Developer pricing is planned, billing is inactive. Cash-out and the experimental smart-account work are not released as production payment features.

Privacy and Terms are available on the site. Independent audit, legal review, support/retention workflows, and ongoing operational monitoring remain work in progress. This is not a claim of an independently audited or insured financial product.

Built for Stellar Hacks: Full Orbit by Tomiwa Sanni, Festus and Faith Ojo. AI assistance was used for research, coding and documentation; the team retains responsibility for the implementation.
