# What is left

Live: https://sendanyway.treshtech.dev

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
- Domain DNS fixed: CNAME sendanyway to cname.vercel-dns.com. Site and claim links open on https://sendanyway.treshtech.dev.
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
- Monitoring, error alerts, support contact, privacy, terms and data deletion path.
- Billing enforcement: first 20 claimed free, pay per use, monthly plans.
- Sponsor reserve abuse limits, low-balance alerts and replenishment process.
- Real phone wallet tests: Varial, Scopuly, xBull, LOBSTR, QR, deep-link approve and return, swap and make-ready approval.
- Tomiwa UI screenshot fixes and final design approval.
- Cash out stays Coming soon. Owllet Pay Nigeria and wider Africa off-ramp research first: Stellar USDC support, KYC, fees, limits, settlement, refunds, support. Then compare other free API off-ramp routes.
- Any Stellar issued asset later, with exact issuer allowlist checks.
- Passkey smart-contract wallet later if the product grows.

## Submission

- Festus email, role and DoraHacks account.
- Faith role and DoraHacks account.
- Product video recorded and uploaded.
- Exact DoraHacks text approved by Tomiwa before registering or submitting.
- Deadline: 29 Dec 2026, 9:00pm WAT. Target well before.
