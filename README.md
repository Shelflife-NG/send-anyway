# Anyway

Send crypto by email. They can claim it when they are ready.

Send dollars to an email or wallet. No setup needed first. They claim with a link; the sender can reclaim unclaimed funds after expiry.

Direct and claimable payment infrastructure for Stellar payments: destination check, direct or claimable routing, claim link that makes the receiver ready, sender reclaim after expiry, signed webhooks, TypeScript SDK. Built for Stellar Hacks: Full Orbit by Tomiwa Sanni, Festus and Faith Ojo.

## Why

A Stellar USDC receiver needs an account and a trustline to the exact issuer before a normal payment works. No trustline, payment fails. Apps keep rebuilding send-to-email-or-phone with claimable balances and return. Anyway is that layer as an API, so any wallet, payroll, remittance, marketplace or creator app can connect once.

## How to run

```bash
npm install
npm run dev
```

Live: https://anyway.treshtech.dev (old https://sendanyway.treshtech.dev web links redirect there; Resend email stays on sendanyway.treshtech.dev, SendPulse fallback sends from anyway.treshtech.dev)

Legal: Privacy Policy at https://anyway.treshtech.dev/privacy and Terms of Service at https://anyway.treshtech.dev/terms, linked from the site footer. Current contact: tomiwa.tresh@gmail.com. Fixed retention periods, self-service data deletion and legal review are still open before public launch.

Brand asset: `public/anyway-logo.png` (exact generated logo, used everywhere; do not redraw as SVG).

Local: open http://localhost:3210

Connect Varial (formerly Freighter), xBull, LOBSTR, or a mobile wallet. Test mode signs in your wallet on Stellar testnet. The internal test issuer only supplies test USDC to connected wallets; it never sends for you.

```bash
npm test
npm run build
```

## Product flow

1. Open wallet goes to Anyway Wallet. Create a wallet or connect one, then send test USDC or test XLM to an email. Status waiting, claim link appears.
2. Open the claim link, claim. Account is made ready, money lands, webhook send.claimed fires.
3. Choose the 48-hour, 7-day or 30-day claim window. After expiry, reclaim from Activity. Money returns, webhook send.returned fires.
4. API docs at /docs shows SDK usage. Pricing at /pricing describes planned developer tiers; billing is not active.

## API

- POST /api/check, destination verdict and route (testnet or mainnet)
- POST /api/transfer-intents: reserve independent email escrow (escrow-prepare), bind signed XDR with a private recovery capability (prepare), then recover the exact transaction after broadcast (recover). Authenticate with the integration API key at preparation.
- POST /api/sends, record a wallet-signed send; the transaction is verified on Stellar first, then claim email and webhooks fire
- GET /api/sends, your sends and webhook log. Full details need your API key (x-api-key) or owner session; without proof, receiver details are masked
- GET /api/sends/:id, one send, same scoping; the claim link token also unlocks its own send
- API keys: create and revoke in Anyway Send after one wallet approval; keys are hashed and stored in Neon
- Developer sends use the developer's own Resend key, email-from, webhook URL and webhook secret from Anyway Send settings. Wallet sends use Anyway's product config. Never mixed
- Webhooks send.waiting, send.landed, send.claimed, send.returned, delivered to the developer webhook URL, HMAC SHA-256 signed with their secret, retried on failure

## Honest status

Test and Live both sign in the user wallet. Test mode uses Stellar testnet and an internal test USDC issuer, not Circle USDC. Live mode uses Stellar mainnet and Circle USDC. Sponsored reserves cover account plus trustline at claim; testnet sponsor is the test issuer, live needs the funded SPONSOR_SECRET wallet. Neon Postgres is used when DATABASE_URL is set, otherwise local files. Resend claim email, reminder and OTP are live, with SendPulse as fallback when Resend hits its limit or is down (Brevo was the first fallback; Brevo closed the account for sending on 24 Dec 2026, and Mailjet was dropped the same day for SendPulse's bigger free allowance). SendPulse fallback code is built; SendPulse account, anyway.treshtech.dev domain authentication and SENDPULSE_API_KEY (or SENDPULSE_CLIENT_ID + SENDPULSE_CLIENT_SECRET) / SENDPULSE_EMAIL_FROM env in Vercel are the remaining setup, then live /api/email-status must confirm sendpulse.configured. The same branded claim, reminder and OTP templates (HTML and plain text) go through either provider. Resend claim email plus OTP delivery were tested in a real inbox; a real SendPulse-delivered email is not proven yet. Licensed cash-out is not built; the wallet button says Coming soon, Owllet Pay Nigeria/Africa is the roadmap plan.

AI assistance was used for research, coding and documentation, disclosed for Stellar Hacks. Team understands and can explain the implementation.

Licence: MIT, see LICENSE. Stellar SDK is official @stellar/stellar-sdk from stellar/js-stellar-sdk.

Submission pack, product walkthrough script, and exact DoraHacks draft preview: SUBMISSION.md. Remaining work and email provider setup: WHATS-LEFT.md. Responsive screenshots in screenshots/responsive-*.png.

## Wallets and database

Connect with Varial (formerly Freighter), xBull, LOBSTR signer extension, or a mobile wallet. Mobile wallet opens a picker for Varial, LOBSTR, HOT Wallet, Scopuly or another WalletConnect wallet; on a phone it deep-links into the chosen app, and QR stays as the desktop option. Connected wallets sign test and live sends. Or paste a receiver Stellar address to check account, trustline, reserve, and route before continuing to send.

WalletConnect needs `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` set in Vercel. Create the project in Reown Cloud, add the value in Vercel project settings, then redeploy. Do not paste it in chat.

Neon Postgres is used when `DATABASE_URL` is set in Vercel. Schema is in `db/schema.sql` and the app also creates the tables on first use: sends, webhooks, receivers. Without `DATABASE_URL`, the app falls back to local file and memory store for local development.

Set these in Vercel project settings, never in chat: `DATABASE_URL`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `NEXT_PUBLIC_BASE_URL`, `WEBHOOK_SECRET`, `CLAIM_VAULT_KEY`, `SPONSOR_SECRET`, `TEST_ISSUER_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `SENDPULSE_API_KEY` (or `SENDPULSE_CLIENT_ID` + `SENDPULSE_CLIENT_SECRET`), `SENDPULSE_EMAIL_FROM` (SendPulse is the fallback sender when Resend hits its limit or is down; product email only). See .env.example for names only.

WalletConnect modal package check: `@walletconnect/modal` is deprecated and replaced by Reown AppKit. Current `@reown/appkit` has a postinstall script and a heavy EVM dependency tree, so it was not installed. The QR popup uses the existing `@walletconnect/sign-client` and `qrcode` packages.

## Wallet, claim onboarding, email confirm, mistake flow

- Anyway Wallet (/wallet, normal people): create passkey/browser wallet (key encrypted on device, backup and private-key reveal in More with passkey/password confirm), import backup, connect Varial/xBull/LOBSTR/WalletConnect, balances, send, swap USDC/XLM, receive QR, claim link, sponsored USDC setup, cash out Coming soon. Activity records everything in the app (swap, send, claim, receive, make-ready, cash out, developer and wallet actions) and merges the wallet Stellar history from Horizon, so past swaps and receives show too. Mobile bottom nav: Home, Activity, 4-dot Menu (Send, Swap, Receive, Claim, Activity, Developers), Receive, More. No menu drawer; header shows the Anyway logo, Test/Live pill in the middle, profile on the right.
- Anyway Send (/developers, builders only): developer gate on first entry, overview, API keys, webhooks, transactions, receivers, settings with the developer's own Resend, email-from, WalletConnect project ID and webhook config, plus API docs under Resources. Normal people never see developer clutter, and developer approval only happens from a tapped button.
- Claim lands in the receiver's own wallet: create here, connect existing, or paste address. Sponsored reserves cover account plus trustline; fee bump covers claim fees. Testnet sponsor is the test issuer. Live needs funded `SPONSOR_SECRET` mainnet sponsor, set in Vercel only.
- Email confirm: 6-digit OTP to receiver email before claim. Resend domain sendanyway.treshtech.dev is verified (DKIM/SPF/MX in DNS); claim email and OTP delivered to a real inbox in testing. Resend sender is Anyway <no-reply@sendanyway.treshtech.dev>; SendPulse fallback sender is Anyway <no-reply@anyway.treshtech.dev> once anyway.treshtech.dev is authenticated in SendPulse. No mailbox is needed to send.
- Mistake email: sender confirms receiver email twice before send. The sender can resend a link to the original email with wallet approval. Recipient changes and early cancellation are disabled. Return is available after expiry.
- New managed email deposits use an independent escrow authority and a signed reservation memo. No escrow secret is returned or required by the SDK. Encrypted journals bind developer ownership and the exact ledger hash. Claim tokens are hashed at rest in sends; the recovery capability is private.
- Recovery honest: browser wallet loss plus backup loss is unrecoverable. Support can audit a send; the sender can resend to the original recipient or reclaim after expiry. Support cannot recover a receiver wallet or reverse a claimed payment.


## Separate wallet and developer dashboard

Normal people use `/wallet`: balance, assets, send, receive, claim link, activity and options, with bottom navigation on mobile. Builders use `/developers`: API keys, webhooks, transactions, receivers and settings. Old `/dashboard` routes redirect to the right place. Logo: an upright A formed from the send sign, black on yellow.


## Roadmap: cash out in Nigeria

Cash out button is in Anyway Wallet, inactive and marked Coming soon. Plan: partner with Owllet Pay for a Nigeria and wider Africa off-ramp so receivers can turn USDC into Naira and other local currency in a bank or mobile money account. Before launch: confirm Owllet Pay Stellar USDC support, KYC, limits, fees, settlement time, refunds, and support path. No cash out is live yet. Later, research other free API off-ramp routes for Nigeria and Africa and compare fees, KYC, limits, and settlement before choosing.

## Brand and colour

- Logo: exact generated send sign made into an upright A, black on yellow, `public/anyway-logo.png`. Use that file everywhere. Do not redraw it as SVG.
- Brand yellow `#fdda24` (hover `#ffe45c`), near-black `#171400`, ink `#0e0f0c`, warm neutral `#efede3`, wash `#f7f6f0`.
- Landing keeps the strong yellow nav, hero and call-to-action band. Wallet and developers use yellow with restraint: accents, active states and the 4-dot menu, on calm light surfaces. Dark mode uses neutral dark surfaces with yellow as accent only.
- Yellow always carries near-black text, never white text on yellow.
- Type: Bricolage Grotesque for display, Archivo for body. Icons: Phosphor duotone.
- Hero wording, chosen by Tomiwa: "Send crypto by email. They can claim it when they are ready." Hero buttons are short actions: Open wallet, Developers. The send page keeps "Send someone money, even if they are not ready" and its button says Send anyway.

## Signing

Every send, swap, claim, make-ready, resend, return and developer approval signs in the user's own wallet. WalletConnect deep-links open the chosen wallet app with the approval request (requestId and session topic), not just the app home screen. WalletConnect requests expire after 300 seconds (the protocol minimum) and the local signing wait times out after about 175 seconds and say plainly that nothing was sent. Returned signatures are checked for the right account and right Test/Live network before anything is submitted. LOBSTR is mainnet-only and is blocked in Test with a plain reason. Coming back from a wallet app shows a checking status instead of silent waiting.

## Repo and deploy

Source: https://github.com/Shelflife-NG/send-anyway (main). Vercel project send-anyway is connected to that repo, so a push to main deploys production to https://anyway.treshtech.dev. Public logo images live in `public/` in the repo. Secrets stay in Vercel env only, never in the repo.

## UI refresh QA

Run the isolated Chromium checks against a local production build (all API and Horizon traffic is mocked; no real funds):

```bash
npx playwright-core install chromium
npm run build
npx next start -H 127.0.0.1 -p 3211
# In a second terminal:
node scripts/browser-qa.mjs
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` for a local browser binary, or `QA_SCREENSHOT_DIR` for test screenshots. See `UI-REFRESH-QA.md` for executed checks and release gates.


## Developer payment recovery

Use the typed SDK in `lib/sdk.ts` and the secure quickstart at `/docs#recovery`. Store the recovery capability privately before broadcast. Do not rebroadcast when uncertain; retry recovery or let the authenticated scheduler reconcile the exact original hash. See `services/jobs-runner/README.md` for the scheduler and release verification.


### Email USDC setup allowance and automatic refund

For eligible email USDC payments, the authority quotes three Stellar base reserves plus a maximum 0.00007 XLM claim fee allowance. At a 0.5 XLM base reserve that is 1.50007 XLM: 1 XLM for a new account, 0.5 XLM for its USDC trustline, and 0.00007 XLM for the claim. The initial two-operation deposit has a separate minimum 0.00002 XLM fee. Two waiting claimable balances also temporarily lock four base reserves (2 XLM today) in the sender's account until claim or reclaim; this is not charged as a fee.

The recipient receives the full quoted USDC. On claim the authority verifies the receiving wallet and uses only the missing reserve and exact settlement fee, returning all unused XLM to the original sender atomically. At the minimum fee bid, a fresh wallet uses 1.5 XLM reserve + 0.00006 XLM fee (refund 0.00001 XLM); a USDC-ready wallet uses 0 reserve + 0.00004 XLM fee (refund 1.50003 XLM). Partial setup uses only the shortfall. The reserve belongs to the recipient wallet and is not spendable while required. Fees and reserve amounts depend on network parameters; congestion can delay settlement rather than silently increase the signed fee. Expired unclaimed transfers can be reclaimed by the sender from Activity (both balances, separate reclaim fee).

See the in-app [network fees guide](https://anyway.treshtech.dev/blog/network-fees).
