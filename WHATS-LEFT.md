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
- Brevo setup done 24 Dec 2026: Tomiwa authenticated anyway.treshtech.dev in Brevo with individual DNS records (Brevo code TXT, DKIM 1/2 CNAME, DMARC TXT, branded/redirection/image CNAME) in the treshtech.dev Vercel zone, no NS delegation, and added A record `anyway` to 76.76.21.21 so the website keeps resolving beside the TXT record. BREVO_API_KEY and BREVO_EMAIL_FROM (Anyway <no-reply@anyway.treshtech.dev>) are set in Vercel and live /api/email-status confirms brevo.configured true, fromDomain anyway.treshtech.dev, needed empty. Do not delete the `sendanyway` CNAME or any Resend/Brevo email records.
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
- Brevo email fallback code is built (24 Dec 2026). Resend stays the main sender; only when Resend hits its limit or is down does Anyway product email (claim, claim OTP, sign-in code, reminder) go through Brevo instead. Brevo message IDs are stored with a `brevo:` prefix so reminder cancel and support know the provider. Developer sends are separate: a developer's own Resend config stays theirs, no Brevo mixing.
  - Setup done 24 Dec 2026 (account, anyway.treshtech.dev authentication, API key and env in Vercel, live email-status verified). Templates are done: the same branded claim, reminder and OTP HTML plus plain text go through Resend or Brevo; free Brevo mail may add a small Brevo sticker. Copy-claim-link remains the last fallback if both providers fail.
  - Known limit: Brevo only schedules 72 hours ahead, so if Resend is limited and a reminder is further out than that, that reminder is skipped; the claim email still sends. A self-scheduled reminder needs the claim link stored encrypted, still roadmap.
  - Trade-offs: free Brevo emails carry a small Brevo sticker. Pricing reason: Brevo Starter $9/month for 5,000 emails, Resend Pro $20/month for 50,000; Brevo is the better free backup now, Resend better value at volume. Re-check before paying.
  - Live root cause found 24 Dec 2026: Resend hit its daily limit and Brevo fallback fired, but Brevo rejected 401 unrecognised IP. Brevo Authorized IPs blocking is on and Vercel outbound IPs change, so Tomiwa must deactivate blocking for API keys in Brevo Settings > Security > Authorized IPs. Authorising one Vercel IP is not enough. After that, retest claim OTP and check inbox for mail from no-reply@anyway.treshtech.dev.
- Monitoring, error alerts, support contact, privacy, terms and data deletion path.
- Billing enforcement: first 20 claimed free, pay per use, monthly plans.
- Sponsor reserve abuse limits, low-balance alerts and replenishment process.
- Real phone wallet tests: Varial, Scopuly, xBull, LOBSTR, QR, deep-link approve and return, swap and make-ready approval.
- Tomiwa UI screenshot fixes and final design approval.
- Cash out stays Coming soon. Owllet Pay Nigeria and wider Africa off-ramp research first: Stellar USDC support, KYC, fees, limits, settlement, refunds, support. Then compare other free API off-ramp routes.
- Any Stellar issued asset later, with exact issuer allowlist checks.
- Claim token bug fixed: new 43-character claim tokens are no longer parsed as Stellar secrets ("expected 56, got 43"). Only legacy links carry an escrow secret.
- Backup no longer blocks claim. Confirmed email links to the new wallet, claim straight away, backup later in More > Private key. Backup download uses file share on touch devices or a real blob download, not a data link.
- Email sign-in in More: code confirms email, links it to the device wallet, or shows which wallet an email belongs to on a new phone. Email alone cannot move money or restore a lost phone.
- Passkey/PIN approval gate on every Anyway browser-wallet signature and private-key reveal. PIN set in More > Transaction approval or at first approval, PBKDF2 digest on device, lockout after 5 wrong tries.
- Smart wallet roadmap: pilot Stellar Smart Account Kit (OpenZeppelin context rules, recovery signer, spending limits) on testnet. Passkey Kit is unaudited, SDP embedded wallets lose access with the one passkey, Blux email accounts are custodial today, Privy adds provider dependency. Research in SECURITY.md.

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
