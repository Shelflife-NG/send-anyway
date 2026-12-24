# Anyway

Send dollars to someone even if their Stellar account is not ready. Money waits safely, or it comes back to you.

Guaranteed delivery infrastructure for Stellar payments: destination check, direct or claimable routing, claim link that makes the receiver ready, expiry refund, signed webhooks, TypeScript SDK. Built for Stellar Hacks: Full Orbit by Tomiwa Sanni, Festus and Faith Ojo.

## Why

A Stellar USDC receiver needs an account and a trustline to the exact issuer before a normal payment works. No trustline, payment fails. Apps keep rebuilding send-to-email-or-phone with claimable balances and return. Anyway is that layer as an API, so any wallet, payroll, remittance, marketplace or creator app can connect once.

## How to run

```bash
npm install
npm run dev
```

Live: https://sendanyway.treshtech.dev

Brand asset: `public/anyway-logo.png` (exact generated logo, used everywhere; do not redraw as SVG).

Local: open http://localhost:3210

Connect Varial (formerly Freighter), xBull, LOBSTR, or a mobile wallet. Test mode signs in your wallet on Stellar testnet. The internal test issuer only supplies test USDC to connected wallets; it never sends for you.

```bash
npm test
npm run build
```

## Product flow

1. Start free goes straight to Anyway Wallet. Create a wallet or connect one, then send test USDC or test XLM to an email. Status waiting, claim link appears.
2. Open the claim link, claim. Account is made ready, money lands, webhook send.claimed fires.
3. Send with 2 minute expiry, wait, reclaim. Money returns, webhook send.returned fires.
4. API docs at /docs shows SDK usage. Pricing at /pricing: first 20 claimed free, then pay per use or monthly.

## API

- POST /api/check, destination verdict and route (testnet or mainnet)
- POST /api/sends, record a wallet-signed send; the transaction is verified on Stellar first, then claim email and webhooks fire
- GET /api/sends, your sends and webhook log. Full details need your API key (x-api-key) or owner session; without proof, receiver details are masked
- GET /api/sends/:id, one send, same scoping; the claim link token also unlocks its own send
- API keys: create and revoke in Anyway Send after one wallet approval; keys are hashed and stored in Neon
- Developer sends use the developer's own Resend key, email-from, webhook URL and webhook secret from Anyway Send settings. Wallet sends use Anyway's product config. Never mixed
- Webhooks send.waiting, send.landed, send.claimed, send.returned, delivered to the developer webhook URL, HMAC SHA-256 signed with their secret, retried on failure

## Honest status

Test and Live both sign in the user wallet. Test mode uses Stellar testnet and an internal test USDC issuer, not Circle USDC. Live mode uses Stellar mainnet and Circle USDC. Sponsored reserves cover account plus trustline at claim; testnet sponsor is the test issuer, live needs the funded SPONSOR_SECRET wallet. Neon Postgres is used when DATABASE_URL is set, otherwise local files. Resend claim email, reminder and OTP code are built; delivery needs RESEND_API_KEY, EMAIL_FROM and a verified sending domain. Licensed cash-out is not built; the wallet button says Coming soon, Owllet Pay Nigeria/Africa is the roadmap plan.

AI assistance was used for research, coding and documentation, disclosed for Stellar Hacks. Team understands and can explain the implementation.

Licence: MIT, see LICENSE. Stellar SDK is official @stellar/stellar-sdk from stellar/js-stellar-sdk.

Submission pack, product walkthrough script, and exact DoraHacks draft preview: SUBMISSION.md. Remaining work and email provider setup: WHATS-LEFT.md. Responsive screenshots in screenshots/responsive-*.png.

## Wallets and database

Connect with Varial (formerly Freighter), xBull, LOBSTR signer extension, or a mobile wallet. Mobile wallet opens a picker for Varial, LOBSTR, HOT Wallet, Scopuly or another WalletConnect wallet; on a phone it deep-links into the chosen app, and QR stays as the desktop option. Connected wallets sign test and live sends. Or paste a receiver Stellar address to check account, trustline, reserve, and route before continuing to send.

WalletConnect needs `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` set in Vercel. Create the project in Reown Cloud, add the value in Vercel project settings, then redeploy. Do not paste it in chat.

Neon Postgres is used when `DATABASE_URL` is set in Vercel. Schema is in `db/schema.sql` and the app also creates the tables on first use: sends, webhooks, receivers. Without `DATABASE_URL`, the app falls back to local file and memory store for local development.

Set these in Vercel project settings, never in chat: `DATABASE_URL`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `NEXT_PUBLIC_BASE_URL`, `WEBHOOK_SECRET`, `CLAIM_VAULT_KEY`, `SPONSOR_SECRET`, `TEST_ISSUER_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`. See .env.example for names only.

WalletConnect modal package check: `@walletconnect/modal` is deprecated and replaced by Reown AppKit. Current `@reown/appkit` has a postinstall script and a heavy EVM dependency tree, so it was not installed. The QR popup uses the existing `@walletconnect/sign-client` and `qrcode` packages.

## Wallet, claim onboarding, email confirm, mistake flow

- Dashboard Wallet: create passkey/browser wallet (key encrypted on device, backup shown once), import backup, connect Varial/xBull/LOBSTR/WalletConnect, balances, send, receive QR, history, sponsored USDC setup. Developers section holds API keys and webhooks separately.
- Claim lands in the receiver's own wallet: create here, connect existing, or paste address. Sponsored reserves cover account plus trustline; fee bump covers claim fees. Testnet sponsor is the test issuer. Live needs funded `SPONSOR_SECRET` mainnet sponsor, set in Vercel only.
- Email confirm: 6-digit OTP to receiver email before claim when Resend delivery works. Env values are set in production; the sending domain still needs Resend verification (SPF/DKIM/DMARC DNS) before mail delivers. Until then claim links are copy/share and OTP cannot send.
- Mistake email: sender confirms receiver email twice before send. Before claim, sender signs to edit receiver email, resend fresh link, or cancel for refund in Transactions. Token rotates, old link dies, audit log records created/otp/email-confirmed/edited/resent/cancelled/claimed. Expiry return unchanged.
- Escrow key is encrypted server-side with `CLAIM_VAULT_KEY` (falls back to `WEBHOOK_SECRET`). Set a dedicated long random `CLAIM_VAULT_KEY` in Vercel before live money. Claim token is hashed at rest; secrets never returned by the sends API.
- Recovery honest: browser wallet loss plus backup loss is unrecoverable. Support can audit a send and, before claim, help the sender edit/cancel with sender signature. Support cannot recover a receiver wallet or reverse a claimed payment.


## Separate wallet and developer dashboard

Normal people use `/wallet`: balance, assets, send, receive, claim link, activity and options, with bottom navigation on mobile. Builders use `/developers`: API keys, webhooks, transactions, receivers and settings. Old `/dashboard` routes redirect to the right place. Logo: an upright A formed from the send sign, black on yellow.


## Roadmap: cash out in Nigeria

Cash out button is in Anyway Wallet, inactive and marked Coming soon. Plan: partner with Owllet Pay for a Nigeria and wider Africa off-ramp so receivers can turn USDC into Naira and other local currency in a bank or mobile money account. Before launch: confirm Owllet Pay Stellar USDC support, KYC, limits, fees, settlement time, refunds, and support path. No cash out is live yet. Later, research other free API off-ramp routes for Nigeria and Africa and compare fees, KYC, limits, and settlement before choosing.
