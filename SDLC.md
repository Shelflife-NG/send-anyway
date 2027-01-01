# Anyway, SDLC

Team: Tomiwa Sanni, Festus and Faith Ojo (roles and DoraHacks accounts to confirm). Stellar Hacks: Full Orbit, deadline 29 Dec 2026, 9:00pm WAT.
Status: working product, Test (testnet) and Live (mainnet) modes, wallet-signed sends.

## 1. Problem, from research

Hero wording: Send money by email, even if they are not on Stellar. Send page wording: send someone money, even if they are not ready. Money waits safely, or it comes back.

A Stellar USDC receiver needs an account plus a trustline to the exact issuer before a normal payment works, 1.5 XLM locked unless sponsored. No trustline fails, no account fails. Apps keep rebuilding send-to-email-or-phone with claimable balances and return. PayPal proved the behaviour mainstream: send to a person without an account, claim by opening one, unclaimed money returns. Full research: ../stellar-research/universal-stellar-infrastructure.md

## 2. Requirements

Functional, MVP:
- Check a destination: account exists, trustline to exact asset issuer, XLM reserve headroom, plain verdict ready or not ready with reasons.
- Send: direct payment when ready. Claimable balance when not ready, receiver claimant before expiry, sender reclaim after expiry.
- Claim link: receiver opens link, account is made ready on testnet, claims, money lands.
- Anyway Wallet for normal people (balance, send, swap, receive, claim, activity, More with private-key reveal and backup, cash out Coming soon) and Anyway Send for builders (gate, overview, API keys, webhooks, transactions, receivers, own Resend/WalletConnect/webhook settings, API docs), waiting, claimed, returned and cancelled sends with transaction hashes.
- Cancel a waiting send by reclaiming after expiry, short expiry option available.
- Signed webhooks on status change, delivery log visible.
- TypeScript SDK snippet and API docs page.
- 
Non-functional:
- Testnet clearly labelled everywhere. Practice asset is test USDC from our practice issuer, not Circle USDC, said plainly.
- No custody claim: claim secret lives in link fragment, server never stores it.
- No secrets in repo. Practice keys generated locally, gitignored.
- Mobile layout checked. Human copy, no AI slop.

Built since MVP: mainnet Circle USDC sends, Resend claim email/reminder/OTP on the verified sendanyway.treshtech.dev domain with SendPulse fallback built for anyway.treshtech.dev (Brevo closed the account 24 Dec 2026; SendPulse fallback is configured in production), developer API keys with Neon storage, developer own Resend/webhook config, sponsored reserves, swap, Anyway Wallet, Anyway Send developer dashboard, signing timeout and wrong-account/network checks, WalletConnect approval deep links. Pricing is proposed, not enforced. Still out: licensed cash-out (Owllet Pay Nigeria/Africa roadmap, button Coming soon), SMS, Soroban passkey smart wallet.

## 3. Architecture

Next.js app, API routes, official @stellar/stellar-sdk, Horizon testnet, Friendbot testnet funding.
Store: Neon Postgres in production (sends, webhooks, receivers, api_keys, dev_config), local JSON fallback for development.
Routing decision: check destination, ready means payment operation, not ready means createClaimableBalance with two claimants, receiver before expiry and sender after expiry.
Claim: claim link fragment carries a token; escrow key is encrypted server-side. Receiver creates or connects a wallet. Managed email settlement uses a sender-funded XLM setup allowance for USDC account and trustline reserve, returning unused XLM automatically. Unclaimed transfers are recoverable after expiry.
Webhooks: HMAC SHA-256 signed payload, delivered to the developer webhook URL with their secret and retries, logged with attempts and target host.

## 4. Test plan

- Unit: routing decision, status transitions, expiry logic. npm test.
- Build and lint pass.
- Live testnet: direct send hash, claimable create hash, claim hash, reclaim path with short expiry where time allows.
- Screenshots desktop and mobile, dashboard, claim, docs.

## 5. Submission checklist, remaining

- Tomiwa review and approval.
- Festus email, DoraHacks team add.
- GitHub repo Shelflife-NG/send-anyway pushed, README and licence in repo.
- Vercel Git deploy from main verified. Site domain changed 24 Dec 2026 to anyway.treshtech.dev; sendanyway.treshtech.dev web requests redirect there, Resend email stays on sendanyway.treshtech.dev, SendPulse fallback will send from anyway.treshtech.dev once the SendPulse account, domain authentication and env are set up.
- Product video under 3 minutes.
- DoraHacks BUIDL submit before 29 Dec 2026, 9:00pm WAT, AI assistance disclosed.

## 6. Testnet evidence, 23 Dec 2026

- Claimable create, 25 test USDC to ada@example.com: 36f9db3c405c67b37f49d29676aaceddb991946a5c21065c796374be743972f4
- Claim, receiver account made ready then claimed: c73a6798811a5f7054000e57e284b96797974782866938fbf56ddd8606faab88
- Direct payment, 10 test USDC to ready account: dd79b0589191c67b110b5905dfc2cd53841b6d928a342acd208346266c73c742
- Claimable create, reclaim test: 94b68e4ee2cbdafb652c7eb79a285f16b228af2407aa4d250f503aa75ff69f55
- Reclaim after expiry, money returned: b40976b862940fd6fd6b9902a57b47b384538b491595701c9ab1c86096f1568b
- Webhooks delivered: send.waiting, send.claimed, send.landed, send.returned

## 7. Finalisation gate, before public live money

Added 24 Dec 2026 after Tomiwa flagged privacy and terms. Privacy (/privacy) and Terms (/terms) pages are live and footer-linked; legal review and the rest below are not thereby complete. Full prioritised checklist: WHATS-LEFT.md, "Finalisation plan, prioritised".

Gate rule: testnet/hackathon work can continue, but Anyway is not final for public live money until P0 is complete or Tomiwa accepts a named risk in writing.

P0 covers: qualified legal/compliance review (operator/entity, custody/escrow, money transmission, sanctions/AML/KYC, consumer, developer liability); data map, fixed retention, deletion/export, unsubscribe and subprocessor list; security review/pen test, key rotation, MFA/least privilege, audit logs, phishing/abuse controls; chain-to-database reconciliation, expiry sweeper, webhook dead-letter, idempotency and live-send kill switch; authority funding and settlement alerts; billing enforcement for first 20 claimed free, pay per use and monthly plans with invoices/tax/dunning/refunds; monitored support mailbox, help/FAQ, incident/status process and runbooks; uptime/error/provider/sponsor monitoring; Neon backup and restore drill, DNS/env-name inventory, rollback; registrar lock/auto-renew, SPF/DKIM/DMARC, bounce/complaint/suppression handling and quota alerts; WCAG 2.2 AA accessibility and device/browser matrix.

P1 covers privacy-preserving analytics, developer trust pack (API versioning, changelog, disclosure policy, DPA/SLA), compliance operations, performance/localisation and brand/trademark/licence checks. P2 covers formal audit/certification, insurance, redundancy, advanced fraud, formal accessibility audit and annual legal/security review.

## Brand

Brand yellow #fdda24, near-black #171400, warm neutral #efede3. Strong yellow landing nav, hero and call-to-action band; restrained yellow accents in Anyway Wallet and Anyway Send; neutral dark surfaces with yellow accent in dark mode. Yellow always carries near-black text. Exact generated A send-sign logo file everywhere, never redrawn as SVG. Bricolage Grotesque display, Archivo body, Phosphor duotone icons.
