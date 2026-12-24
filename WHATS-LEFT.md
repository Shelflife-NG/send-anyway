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

## Tomiwa must do

### 1. Verify the Resend domain, so email and OTP deliver

Env values are already set, but Resend rejects mail because sendanyway.treshtech.dev is not verified.

1. Open resend.com, sign in, go to Domains, Add domain.
2. Enter sendanyway.treshtech.dev.
3. Resend shows DNS records, usually DKIM TXT/CNAME records, an SPF TXT record and an MX record for the sending subdomain. Copy each record exactly.
4. Open the DNS host for treshtech.dev, add every record Resend gave, with the exact name, type and value. Do not change existing records for other services.
5. Add a DMARC TXT record if Resend asks, or _dmarc with v=DMARC1; p=none; rua=mailto:your real email.
6. Back in Resend, click Verify. DNS can take minutes to a few hours.
7. Confirm EMAIL_FROM in Vercel is on that verified domain, for example Anyway <no-reply@sendanyway.treshtech.dev>. No mailbox is needed to send; set reply-to to a real inbox in Resend or the app later if replies matter.
8. Redeploy, then test: send to your own email in Test mode, check inbox and spam, open the claim link, request the 6-digit code, claim.

### 2. Fund the live sponsor wallet

SPONSOR_SECRET is set, but the sponsor account does not exist or is not funded on mainnet, so brand-new live receivers cannot be set up yet.

1. Open the sponsor wallet in a Stellar wallet app. Use a separate wallet only for sponsoring, never your personal wallet.
2. Buy or send XLM to its public address on mainnet. Each new receiver locks about 1.5 XLM, so fund for the number of new receivers expected, plus a buffer for fees. Example: 100 new receivers need about 150 XLM locked.
3. Confirm the balance shows on a Stellar explorer.
4. Tell Muse it is funded. Muse will run a build-only check first. A tiny live test send happens only with your approval.

### 3. Delete the two old env vars in Vercel

Code no longer reads them, and the connector cannot delete sensitive vars.

1. Open vercel.com, project send-anyway, Settings, Environment Variables.
2. Delete DEMO_ISSUER_SECRET and DEMO_SENDER_SECRET.
3. Keep TEST_ISSUER_SECRET. It is the practice-money issuer only.
4. Redeploy after deleting, or wait for the next deploy.

### 4. GitHub push and Vercel Git link

Public repo Tresh/send-anyway exists but only has a README. Muse push is blocked until the repo is selected for Muse write access.

1. Open https://github.com/apps/meta-muse-ai/installations/new
2. Choose your account, then select the send-anyway repository, save.
3. Tell Muse it is selected. Muse will refresh the clean pack, secret-scan it, push source with package-lock.json, clone it fresh, run install, tests, build and dev, then connect the repo to the Vercel project and verify a push deploys to the domain.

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
- Public GitHub repo pushed and verified, linked in the draft.
- Exact DoraHacks text approved by Tomiwa before registering or submitting.
- Deadline: 29 Dec 2026, 9:00pm WAT. Target well before.
