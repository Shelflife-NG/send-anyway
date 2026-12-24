# What is left

Live: https://anyway.treshtech.dev

## Fixed in code

- Claim and cancel sponsor a fresh escrow account plus trustline automatically, so first try works.
- Sender proof verification fixed. Edit email, resend, cancel and developer settings save work with a wallet signature naming the exact action.
- SDK contract matches the API: check, recordSend for a wallet-signed send, getSend, listSends. Base URL is the live domain.
- Developer API keys: wallet approval to list, create and revoke; hashed in Neon; wrong or revoked keys rejected.
- Developer webhooks deliver to the developer URL, signed with their secret, retried, logged. Internal receiver verifies HMAC.
- Developer sends use the developer's own Resend key and email-from. Wallet sends use Anyway product config.
- Send reads are scoped and masked without proof. Recorded sends, claims and returns are verified on Stellar.
- Basic rate limits on check, record, claim, OTP, keys and config.

## Done since the last check

- Resend domain sendanyway.treshtech.dev verified in DNS. Claim email and OTP delivered to a real inbox. Sender Anyway <no-reply@sendanyway.treshtech.dev>.
- Domain changed 24 Dec 2026: anyway.treshtech.dev added to the Vercel project and NEXT_PUBLIC_BASE_URL set to https://anyway.treshtech.dev in Production and Preview. Code redirects sendanyway.treshtech.dev web requests to anyway.treshtech.dev with the same path, so old claim links keep working. Resend sender stays Anyway <no-reply@sendanyway.treshtech.dev>, do not touch its DKIM/SPF/MX records.
- Brevo closed the account for sending permanently on 24 Dec 2026 (Terms/Anti-Spam review; appeal possible but uncertain). SendPulse replaced Brevo as fallback the same day (Mailjet considered and dropped for SendPulse's bigger free allowance). Do not delete the `sendanyway` CNAME, the `anyway` A record (76.76.21.21) or Resend email records. Old Brevo DNS records can stay harmlessly or be removed later.
- Old demo env vars deleted in Vercel. Code reads TEST_ISSUER_SECRET only for practice money.
- Source pushed to https://github.com/Shelflife-NG/send-anyway with public logo images. Vercel Git connected; push to main deploys production.
- Full platform test passed on testnet: wallet, send, claim, email, OTP, swap, developers API, webhooks, docs, pricing, landing.
- Signing audit done everywhere: approval deep links, timeout, wrong account/network rejection, LOBSTR blocked in Test, developer approval only from a tapped button.
- Hero wording chosen: "Send money by email, even if they are not on Stellar." Buttons Open wallet and Developers.
- Pricing free allowance is first 20 claimed sends. Cash out button is Coming soon; Owllet Pay Nigeria/Africa is the off-ramp roadmap.

## Tomiwa must do

### 1. Fund the live sponsor wallet when money is available

Testnet sponsoring works with practice XLM. Live brand-new receivers still need the sponsor wallet funded with real XLM: about 1.5 XLM locked per new receiver, plus fee buffer. SPONSOR_SECRET is already set in Vercel. Fund the separate sponsor wallet on mainnet, confirm the balance on an explorer, then a tiny live test only with Tomiwa approval. Until then, live receivers who already have a funded wallet and trustline can still receive.

### 2. Real phone retest

Scopuly send and swap approval popup, approve and return. Reject any old pending Scopuly request first. Also Varial, xBull and LOBSTR approval where available, QR connect, make-ready approval.

## Still to build or decide

- Resend bounce and complaint webhooks, then inbox, spam, reminder and bounce tests.
- SendPulse email fallback code is built (24 Dec 2026). Resend stays the main sender; only when Resend hits its limit or is down does Anyway product email (claim, claim OTP, sign-in code) go through SendPulse instead. Codes go SendPulse-first when configured. SendPulse message IDs are stored with a `sendpulse:` prefix. Developer sends are separate: a developer's own Resend config stays theirs, no SendPulse mixing.
  - Setup still needed from Tomiwa, in his own browser (new-IP caution after Brevo): SendPulse account, SMTP section, authenticate anyway.treshtech.dev (SendPulse generates DKIM/SPF/DMARC TXT records; add them in Vercel DNS under treshtech.dev with names sign._domainkey.anyway, anyway, _dmarc.anyway exactly as SendPulse shows, confirm any wildcard-override popup, never delete the anyway A record or Resend records), add sender Anyway <no-reply@anyway.treshtech.dev> on that authenticated domain, generate an API key in Account settings > API > API keys (or copy Client ID + Secret), put SENDPULSE_API_KEY (or SENDPULSE_CLIENT_ID + SENDPULSE_CLIENT_SECRET) and SENDPULSE_EMAIL_FROM=Anyway <no-reply@anyway.treshtech.dev> into Vercel Production env, redeploy, verify /api/email-status sendpulse.configured, then real inbox test. Templates are done: the same branded claim, reminder and OTP HTML plus plain text go through Resend or SendPulse. Copy-claim-link remains the last fallback if both providers fail.
  - Known limit: SendPulse cannot schedule transactional email, so reminders stay Resend-only; if Resend is limited, that reminder is skipped and the claim email still sends through SendPulse. A self-scheduled reminder needs the claim link stored encrypted, still roadmap.
  - Trade-offs: free SendPulse is 12,000 emails/month, 50/hour (about 400/day). Resend free is 100/day, 3,000/month; Resend Pro $20/month for 50,000 is better value at volume. Re-check before paying.
  - History: Resend hit its daily limit 24 Dec 2026, Brevo fallback fired, then Brevo blocked IP, then said account not activated, then closed the account for sending. That is why SendPulse replaced it.
- Real phone wallet tests: Varial, Scopuly, xBull, LOBSTR, QR, deep-link approve and return, swap and make-ready approval.
- Tomiwa UI screenshot fixes and final design approval.
- Cash out stays Coming soon. Owllet Pay Nigeria and wider Africa off-ramp research first: Stellar USDC support, KYC, fees, limits, settlement, refunds, support. Then compare other free API off-ramp routes.
- Any Stellar issued asset later, with exact issuer allowlist checks.
- Claim token bug fixed: new 43-character claim tokens are no longer parsed as Stellar secrets ("expected 56, got 43"). Only legacy links carry an escrow secret.
- Backup no longer blocks claim. Confirmed email links to the new wallet, claim straight away, backup later in More > Private key. Backup download uses file share on touch devices or a real blob download, not a data link.
- Email sign-in in More: code confirms email, links it to the device wallet, or shows which wallet an email belongs to on a new phone. Email alone cannot move money or restore a lost phone.
- Passkey/PIN approval gate on every Anyway browser-wallet signature and private-key reveal. PIN set in More > Transaction approval or at first approval, PBKDF2 digest on device, lockout after 5 wrong tries.
- Smart wallet roadmap: pilot Stellar Smart Account Kit (OpenZeppelin context rules, recovery signer, spending limits) on testnet. Passkey Kit is unaudited, SDP embedded wallets lose access with the one passkey, Blux email accounts are custodial today, Privy adds provider dependency. Research in SECURITY.md.

## Finalisation plan, prioritised (added 24 Dec 2026)

These are launch gates, not decoration. Privacy Policy (/privacy) and Terms (/terms) pages are live and footer-linked, with tomiwa.tresh@gmail.com as current contact; that does not mean legal review or the rest of finalisation is done. Hackathon testnet can continue while these are built, but public live-money launch should not be called final until every P0 item is done or Tomiwa explicitly accepts the risk in writing.

### P0, before public live money

- Legal and compliance: qualified legal review of Privacy/Terms and the product itself. Confirm operator/legal entity, contact, governing law and effective date. Review custody/escrow, money transmission/payment licensing, claim-link bearer risk, sanctions/AML/KYC duties, consumer disclosures, age limits, prohibited use, fees, expiry/refund, failed/returned sends, cash-out partner responsibility and developer API liability. Check Nigeria data protection duties and any other market we actively serve; do not rely on a copied template.
- Data rights and retention: data map for email, wallet address, sends, notes, OTP hashes, encrypted backups, users/survey/promo consent, activity, API keys, webhooks and logs. Fixed retention schedule for each, deletion/export/correction path (self-service where possible), promo unsubscribe, cookie/analytics consent where needed, subprocessor list (Vercel, Neon, Resend, SendPulse, WalletConnect/Reown, Horizon providers) and breach notification process. Stellar ledger data cannot be deleted; say that plainly.
- Security review: threat model and independent review/pen test of claim token, escrow vault, sponsor keys, wallet backup/PIN/passkey, API keys, owner sessions, webhooks, rate limits and admin access. Dependency, secret and SAST scanning in CI; key rotation/revocation runbook; least-privilege production access with MFA; audit logs that never store secrets, OTPs or claim tokens. Phishing/abuse controls: sender verification, claim-email rate limits, amount/new-account limits, suspicious-pattern alerts and a fraud-report path.
- Money correctness: chain-to-database reconciliation job, expiry/return sweeper, reminder reliability, webhook retry/dead-letter handling, idempotency on every money-moving API, duplicate-send protection, sponsor reserve accounting and a kill switch that pauses new live sends without trapping waiting claims.
- Sponsor controls: funded live sponsor, per-receiver/per-sender/per-app caps, low-balance and abnormal-drain alerts, replenishment owner and process, separate test/live sponsor accounts, reserve-revocation policy that never strands a receiver without warning.
- Billing enforcement: first 20 claimed free counted once per workspace/domain, pay-per-use and monthly plan metering, invoices/receipts, tax handling, failed-payment/dunning, refunds/credits, plan limits and abuse/fair-use rules. Pricing page must match enforced behaviour before charging anyone.
- Support and incidents: monitored support mailbox on our domain (current Gmail contact is interim), reply-to on claim/OTP mail where safe, help/FAQ for lost link, wrong email, expired send, lost PIN/backup and failed claim, support hours and response target, escalation owner. Incident plan with severity levels, status page or status notice, user/developer communication templates and runbooks for email-provider closure, sponsor drain, database outage, Stellar/Horizon outage, key compromise, phishing copycat and bad deploy rollback.
- Monitoring and alerts: uptime checks for site, wallet, claim, API and email-status; error tracking; alerts for claim failures, email failures/quota, webhook failures, sponsor balance, database errors and unusual send volume. Dashboard for sends waiting/claimed/returned/expired and provider health. No claim tokens, OTPs, private keys or full emails in logs/analytics.
- Backups and recovery: Neon backup/point-in-time recovery confirmed, restore drill into a separate environment, export of DNS records and Vercel env names (not secret values in docs), repo mirrors, documented RTO/RPO and a tested rollback path. Encrypted wallet backup restore and wrong-PIN path tested on a second device.
- Domain and email deliverability: registrar lock, auto-renew and renewal owner for treshtech.dev; DNS record inventory backed up; SPF/DKIM/DMARC alignment checked for every sending domain, DMARC moved from monitoring toward enforcement gradually; bounce/complaint/suppression webhooks for Resend and SendPulse; provider quota alerts before limits; unsubscribe handling for promo mail; no-reply must not trap people who need help.
- Accessibility and device quality: WCAG 2.2 AA pass for landing, wallet, claim, developers, docs, privacy and terms: keyboard order, visible focus, labels, error announcements, contrast in light/dark, zoom/reflow, reduced motion, screen-reader names and touch targets. Browser/device matrix including low-end Android, iOS Safari, desktop wallets and WalletConnect deep links.

### P1, launch quality

- Privacy-preserving product analytics: funnel for visit, wallet created/connected, send started, email delivered, claim opened, OTP verified, claimed, returned. No claim token, OTP, private key, full email or note text in analytics. Consent/opt-out where required and a named owner for reviewing numbers weekly.
- Developer trust pack: API versioning and deprecation policy, changelog, sandbox/test guidance, webhook replay tool, status history, security contact, responsible-disclosure policy, data-processing terms for business customers and support/SLA by plan.
- Compliance operations: sanctions/abuse screening decision documented, record-keeping period, tax/invoice process, vendor risk register and exit plan for Vercel, Neon, Resend, SendPulse, WalletConnect/Reown and Horizon.
- Performance and reach: Core Web Vitals budget, image/font weight, slow-network claim flow, timezone/currency wording, plain-language review and localisation decision. SEO canonical/sitemap/robots checked after domain or legal-page changes.
- Brand/legal assets: Anyway name/domain/trademark search, logo ownership files, open-source licence and dependency licence inventory, social handles and lookalike-domain monitoring.

### P2, scale

- Formal audit/certification path if enterprise customers ask, dedicated support/SLA, insurance review, multi-region/status redundancy, advanced fraud scoring, formal accessibility audit, localisation, app-store/PWA packaging decision and annual legal/security review calendar.

## Submission

- Festus email, role and DoraHacks account.
- Faith role and DoraHacks account.
- Product video recorded and uploaded.
- Exact DoraHacks text approved by Tomiwa before registering or submitting.
- Deadline: 29 Dec 2026, 9:00pm WAT. Target well before.

- Email code + PIN encrypted backup implemented locally: claim create sets
  PIN and saves ciphertext, wallet More > Encrypted backup saves/re-saves,
  onboard Restore with email and PIN decrypts on device. Needs live phone
  test after deploy, including wrong-PIN and new-device restore.
- Users tracking (`users` table): email, wallet, verified flag, promo
  consent with time/source, onboarding survey answers, last seen.
  Onboarding survey is one question per screen after wallet/claim create.
