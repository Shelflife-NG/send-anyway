# Security release and mainnet gate — historical record

This document records earlier release checkpoints. For the current deployed managed Mainnet email authority and sender-funded USDC activation, see [README.md](README.md) and [SECURITY.md](SECURITY.md). Earlier disabled-feature statements did not describe the January 2027 rollout.

**Do not use Anyway for substantial funds on the basis of this PR alone.** The current browser wallet remains a single Stellar G-account seed protected by a local device encryption key and approval UI, not a hardware-enforced signer. A compromised origin can bypass that UI. No independent audit has been performed.

## Implemented in this release
- New Live email/claimable sends are disabled at review, transfer-intent preparation and sponsored submission. Direct wallet-address sends remain available. Test email sends remain for validation. The registration endpoint still accepts verified, already-broadcast historical transactions so funds are not stranded; this is not a permission to create new Live email escrows externally.
- Sender API cannot cancel a waiting transfer before expiry or change recipient email. Resend is limited to the original recipient, once per ten minutes, and blocked while a verified grant is active. Legacy links still rotate on resend. After expiry the sender signs the on-chain return if the original balance still exists. The sender knew the escrow seed in the old client design; **these API controls cannot revoke a key already held by the sender**.
- Email claims require a valid, unexpired recipient verification grant even if mail configuration is unavailable. Claims use atomic claim-and-payment operations. Before submission the exact transaction hash is saved; retries and the authenticated jobs endpoint reconcile from the chain, not from a wallet balance. Unknown or legacy two-stage claims whose balance is already consumed require support reconciliation; do not resend.
- Receipts verify the original transaction and current state against Stellar. A reserved, expired, returned, cancelled or unverified payment is not proof of delivery. Legacy two-stage settlement receipts may show unverified pending manual reconciliation. Users should independently confirm the receiving wallet, asset issuer and network.
- New encrypted backups use a unique 128-bit randomly generated recovery code, PBKDF2 and AES-GCM, separate from device approval PIN. The ciphertext prefix indicates version 2; no DB column change. Existing PIN backups still decrypt; an existing wallet's key/address is not modified. Existing users should upgrade in Settings, then test restoration on a separate device before deleting any old private-key backup. New backups must be wallet-signed.
- HSTS, restricted device permissions, existing frame/form CSP plus a non-enforced CSP reporting policy. Report-only is NOT XSS prevention. Review violations, implement nonce-based enforcement on a preview deployment and test all wallets before enabling it.

## Deployment order / Neon
1. Keep the current production data intact. Use Neon branch/snapshot and ensure recoverability before deployment.
2. PR #6 and its documentation have been merged. PR #7 targets main; require green CI and review before merging.
3. On a separate Neon preview branch, run the current repository `db/schema.sql`, then `db/verify.sql` with **Run**, not Explain. Production must already have migrations 003 and 004. No extra schema migration is needed for this security release. If a relation is missing or duplicates are reported, halt and reconcile rather than delete rows. See db/README.md.
4. Validate `GET /api/health` returns HTTP 200 and database connected on preview, then production. A screenshot of SQL execution alone never proves Vercel points at that database.
5. Keep backup of old vault key, existing ciphertext and original transfer data; never rotate the key without a re-encryption migration. Give the app a least-privilege runtime database role separate from migration/admin access; restrict direct DB access, run restore drills.

## Vercel / secrets
- Production and Preview must use the correct, separate `DATABASE_URL` values. Keep existing `CLAIM_VAULT_KEY` (or existing fallback WEBHOOK_SECRET if originally used) unchanged until audited secret migration. If it never existed but encrypted records exist, first identify the historic key; **do not randomly replace it**. Never expose it as NEXT_PUBLIC.
- Set `ENABLE_MAINNET_SPONSORSHIP=0` for the public release. Do not fund or enable the sponsor purely to make new live email transfers work. Existing live claims requiring sponsor setup or fee cover need supervised recovery using a dedicated low-balance sponsor after review. Do not change a user wallet seed.
- Configure a strong random `CRON_SECRET` and the dedicated Cloudflare worker under `services/jobs-runner` to invoke authenticated GET `/api/jobs` every two minutes. The isolated Testnet runner is restricted to network=testnet. Observe scheduled invocation, actual recovery of the original hash, and external receiver retry with identical event ID and valid signature before release; successful job invocation alone is not delivery evidence. Monitor HTTP failures, old pending intents, waiting sends with a claim_tx, and exhausted retries. The endpoint never resubmits a payment.
- Verify `TEST_ISSUER_SECRET`, `WEBHOOK_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, optional SendPulse credentials and WalletConnect project configuration on applicable environments; use restricted credentials; don't reuse project secrets in Preview.
- Enable MFA, limit GitHub/Vercel/Neon administrative access, protect main branch, require green CI and review. Turn on secret scanning and dependency alerts. Configure redacted error monitoring (no secret, recovery code, OTP, claim link, signed envelope or customer email in logs).
- Configure SPF, DKIM, DMARC and verified sender domain; handle email delivery failure without bypassing verification. Run actual mail tests with your own test inboxes.

## Release validation before large real funds
- Existing test and live wallets still open, unlock, sign and display same public key. Separate test device restores legacy and v2 backups, verifies same public key, and independently checks balance. Sign out and restore without replacing an unbacked wallet.
- Test actual Stellar **Testnet**: XLM/USDC direct payments, activation, trustline, email OTP and claim, premature cancellation and email mutation rejected, claim before expiry and return after expiry, double click/race, wrong grant, expired grant, provider failure, submit timeout, lost DB response, scheduled reconciliation and webhook delivery. Verify ledger effects and fees for both sides. Never use actual funds to test a broken flow.
- Confirm responsive/mobile browser regression, external wallet integrations and physical Android/iOS devices. Test CSP enforcement in preview and audit dependencies.
- Independent wallet/escrow cryptography and app/API audit, penetration test, threat model, remediation retest, incident response exercise, monitoring & support and legal/compliance review appropriate to markets. No claims of insurance/regulation/audited status unless true. Establish limits and risk monitoring before any graduated mainnet rollout.

## Smart-account and escrow pilot (blocked from production)
A separate, opt-in Stellar Smart Account Kit testnet proof of concept must demonstrate WebAuthn key-bound authorization, recovery signer, transaction-policy enforcement (amount limits and confirmation for exceptional outflows), revocation, sponsor cap and recovery drills. Confirm current SDK/network compatibility and have an external expert review the design. Do not silently convert or move existing G-account funds. Migration must create a separate verified destination, explicitly show fees/reserves/trustlines, require informed consent and signed transfer, allow the old wallet to remain, and be reversible operationally before funds are moved.

For email payments, the new claim authority must be independent of the sender (the original client-created escrow key fails this requirement). Design reviewed custody/signing service or audited contract with the sender unable to claim before expiry on chain. Keep OTP fail-closed, immutable recipient, atomic settlement, durable idempotency, independently verifiable receipt and tested after-expiry return. Require audit and controlled pilot before switching on Live email. Do not add a configuration flag that bypasses this release gate.

References: https://developers.stellar.org/docs/build/guides/transactions/claimable-balances ; https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html ; https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html .

## Dependency audit
The blocking CI scan detected transitive Axios 1.20.0, es-toolkit 1.45.1, and node-semver 7.8.4 advisories. Targeted npm overrides pin Axios 1.23.0, es-toolkit 1.53.1, and semver 7.8.6 without downgrading Stellar SDK, WalletConnect, or Varial. The local production dependency audit reports zero known vulnerabilities after installing the new lockfile. Confirm CI, actual wallet-provider handoffs, and monitor future advisories; an audit result is not an application security review.

## Next release: required email recovery and Testnet escrow authority
- New browser wallet creation no longer requires email. The existing G-account, external wallet, and email recovery paths are retained. A passkey is preferred when available; the PIN remains the fallback approval method. These are local approval controls, not a hardware-backed Stellar signing architecture.
- New built-in wallets must complete verified email backup (v2 encrypted ciphertext) before sending/swapping through Anyway. Wallet creation still has no email field. Home and Security prioritize email verification and encrypted recovery; an encrypted JSON download is the second, additional method, never a substitute for email. Reminders persist until email backup is confirmed. Existing wallets are prompted without blocking their existing funds; external wallets retain their own recovery model. Never store the recovery code with the file.
- Testnet email review now obtains a short-lived sealed server reservation. New intents bind its recipient, amount, asset, network, sender, deadline and ID to the approved on-chain claimant address and reject client-supplied escrow seeds. Old transfer recovery remains supported. This removes sender access to newly generated escrow seeds through the ordinary review flow, but the app server still has decryption authority. Do not enable Live email claims on this basis.
- Existing developer Resend credentials, webhook secrets and WalletConnect project IDs already use the server vault; API keys are hashed. Keep the historical vault key unchanged. Production should migrate escrow signing to an independently controlled non-exportable signer or audited contract, use a narrowly scoped signing service, and enforce role separation, rate limits, budgets, monitoring and audited recovery. The isolated experiments/managed-signer adapter verifies the exact claim transaction and verifies the KMS Ed25519 signature; its mocked unit tests pass. Actual cloud provisioning, separately controlled authorization, key economics and independent review remain necessary; a Vercel environment secret alone does not provide these properties.
- Normal transactions are self-funded: the user's wallet pays network fees and reserves in XLM, with no two-per-day transaction quota. The optional ordinary Testnet direct fee sponsorship path is disabled even if an obsolete sponsor secret remains configured. Testnet escrow/setup safeguards protect disposable issuer funds, not customer payment volume. Live self-paid USDC setup is not subject to a sponsor quota. Guides explain getting XLM, funding, network fees and cash-out; no bank withdrawal provider is integrated. Future universal subsidy requires sustainable economics and a dedicated funded treasury. The isolated transient escrow experiment failed ledger validation; do not enable it.
- A Soroban smart account pilot must use the official Smart Account Kit or another independently reviewed contract with passkey authorization, recovery/rotation, relayer and SAC USDC compatibility. The pilot must be opt-in and Testnet-only; never silently convert a G-account or change its seed/address. An isolated browser pilot is in experiments/smart-account; it builds with pinned SDK dependencies, but actual Testnet execution, recovery signer/relayer/SAC USDC integration and audit are outstanding. Test mobile WebAuthn, lost-device recovery, relayer failure, replay, fee budgets and external interoperability before any real-fund pilot.

No new SQL migration is introduced; existing journal schema and vault key are required. The former optional TESTNET_FEE_SPONSOR_SECRET is no longer used for ordinary fee cover. Validate the existing migrations and Vercel configuration against the release checklist before merging.


## Live email release gates (current status)
The previous Testnet settlement validated XLM and USDC with a seeded verification grant; it did not validate inbox delivery or production smart-account signing. New Mainnet email is deliberately blocked at both UI and API. There is no safe toggle that turns the prototype into audited independent signing.
- Engineering: select and implement independently controlled escrow signing or an independently audited contract, exact recipient grant verification and expiry/return authorization independent of the app, funded claim-transaction fee/reserve payment without requiring Anyway to subsidize every recipient, durable replay/reconciliation, and key lifecycle/rotation. Validate deposit, payout, expiry, provider failover, duplicate/retry, abuse, and recovery on real Testnet.
- Smart account: the isolated passkey pilot is not a production signing architecture. Complete independent recovery and rotation, actual contract onboarding, relayer/SAC USDC support and threat-model review; never silently migrate existing classic addresses.
- Operator: verify deployed database URL, historical vault key, verified sender domain, Resend and cron credentials. Use a separate preview/test database and controlled inboxes for actual OTP and backup restoration checks. Do not post secret values in tickets/chat. Mainnet enablement needs independent review and a staged release with monitoring and emergency pause. No real funds used for QA.

## Follow-up engineering (27 December)
- The recovery-test label selector was corrected while retaining all encrypted backup, signature, restore and reload assertions; that revision passed the full Reliability QA and dependency audit.
- A separate smart-account recovery flow now adds a distinct on-chain passkey, verifies a fresh assertion, exports only public recovery metadata, and restores with the alternate passkey in a clean browser. Actual Testnet deployment, funding, signer enrollment and clean-browser recovery were confirmed. This is still an isolated localhost harness, not a customer wallet or complete email recovery. No existing wallet is changed.
- The managed signer now has a concrete separate authorization boundary and isolated database adapter. It binds recipient approval, deposit and exact payout hash; checks the live on-chain balance; consumes one durable authorization before calling KMS; and verifies the returned signature. The tests use mock KMS and separate SQL interfaces. Real deployment, verified deposit ingestion, independent email service and recovery/expiry reconciliation remain required.
- A nonce-based CSP replaces the report-only script policy in this branch. Every page render receives a unique nonce; inline event handlers and arbitrary script tags are blocked. Existing inline CSS and HTTPS/WSS wallet connections are still allowed for compatibility. Browser tests explicitly attempt an unauthorized inline script. Dynamic rendering is necessary for nonces; this is a performance/security tradeoff and does not replace independent review.

### Independent recovery signing evidence (Testnet only)
The pilot installs a one-of-N threshold policy and synchronizes the signer set after enrollment. A real Testnet run deployed account `CAYLBZ3GKSHIP4L7UJO2QO5USLSO4IWDJ4IKEITNAWATFTXGSBB7JKSY`, funded it with faucet XLM, enrolled a second passkey and restored its original address in a clean Chromium context containing only the synthetic recovery credential. The recovered account signed a 0.1 Testnet XLM payment, confirmed by transaction `4a08edb2c715e6adcd190af681d629c2312449603f10d0dfa03c09e6631cd9a9`. No real funds or production credentials were used. Both enrolled passkeys are independently capable of spending; the recovery passkey must therefore be protected just as carefully as the original. Physical authenticator compatibility, production onboarding, signer revocation/rotation, fee handling and independent review remain launch gates.

## Integrated preview work (28 December 2026)
- The app now has an actual `/wallet/smart` route on Preview/local builds, linked from wallet onboarding. It uses the pinned Smart Account Kit with a separate Testnet account model; existing classic wallets are untouched. It creates a passkey, enrolls a second signer, supports encrypted recovery metadata delivered after email verification, restores with the recovery code and a fresh passkey assertion, displays XLM/USDC via SACs, and signs direct payments. A replacement signer can be enrolled before revocation; review the on-chain signer set. Real browser Testnet deployment, enrollment, encrypted backup (mail stub), clean-context recovery and recovered-passkey payment passed at `09ae315feb91a57bd427ae768225015d089cb9b214adda7f4fb118c15accce08`. No real funds. Fee payer is disposable Testnet-only; no production fee-relay or classic-to-contract integration is implied.
- Separately deployable independent email authority is in `services/email-authority` with Dockerfile and separate schema. App integration uses managed reservation memo, independent deposit verification, service-owned OTP, fixed KMS key and atomic payout journal. Old escrow records retain their original path. Real cloud KMS, the separately hosted authority, controlled mail delivery, independent security review and Mainnet enablement are not yet verified. Configure only Preview. Existing Neon schema does not need another migration; the independent authority uses a separate database.
- Corrected CSP regression to inject an unnonced script into actual network-delivered HTML rather than privileged DevTools evaluation. The policy remains enforced.
- Independent authority actual Testnet settlement: XLM deposit `09a0113d09aba78c5dbfdaab26a8e8f5e65af1ad6bb546e0bd6974a446eab93e`, payout `a0faad531387b087a52a10c04f149282056616432701586bbd455496bcc0756b`; USDC deposit `2bf8ffec1aba4c21c166be6ab02e901fc55b87b7554df8248768e1f2c9472b69`, payout `3be1be8163c22487a29c8c5d915114d65f7ee49b44d25c09aa6a267b32555e91`. Local KMS and mail substitutes were used; the on-chain transactions are genuine Testnet transactions. Actual cloud deployment and real inbox verification remain outstanding.
- The production app health endpoint reported HTTP 200 and database connected on 28 December 2026 after the operator ran the app schema/verification. Do not rerun production schema solely for this release. The authority needs a separate database as described in its README.
- A second browser recovery/rotation run timed out at the recovery step. The earlier complete recovery and payment test is valid, but repeatability and revoked-signer rejection have not yet been established by that run. Keep the smart-wallet feature preview-only.


## Zero-budget Privy + Cloudflare alternative (29 December)
The independent authority core is shared by the optional Google Node service
and the new Cloudflare Worker. The latter uses a dedicated Privy Stellar
wallet with P-256 request authorization, exact approved transaction hash,
and local Ed25519 signature verification. Both remain Testnet-only, and
no user wallet or historic escrow is migrated. Provider, email, and
Cloudflare Free CPU-quota verification with actual credentials remains a
release gate. See services/email-authority/FREE-TIER-DEPLOYMENT.md.
- Five targeted tests passed (existing KMS settlement, Privy Worker settlement, recovery encryption, invalid destination/amount/network/expiry, invalid returned signature).
- Wrangler 4.177.0 dry-run bundle passed: 310.41 KiB compressed. A local workerd launch was blocked by the execution environment's network-interface restriction; actual Cloudflare CPU quota has not been measured.
- Actual Testnet XLM deposit `54d2cf08294312f06fff0acfdff79283421b89e74e1d026f04de577843e66a34`, payout `2c453affad925b60aa762c897620968c36b9824fc4f492630a6356407643834f`; USDC deposit `ac802de2e2109b9431035d72067cb5bc30aa82777498f090f9d3d44575ef5376`, payout `08d55bcdec334e87af22bebee232d337943bdafb844e3cc7ba240c874e7296bd`. The Worker handler and request signatures were exercised with mocked Privy and Resend, actual Stellar Testnet settlement. No live service credentials or real funds were used.

### Permanent authority environments
PR #7 uses fixed Mainnet/Testnet network configuration and isolated endpoints,
database credentials, escrow wallets and authorization keys within one provider
account. New Mainnet email payments remain opt-in at both app and authority;
turning off new reservations does not disable existing claim reconciliation.
Mainnet-shaped tests use mocks without real funds. A successful Testnet
ledger test is not evidence of funded Mainnet infrastructure or real
provider security. See services/email-authority/FREE-TIER-DEPLOYMENT.md.

The Privy Worker uses Resend as primary and SendPulse as its only fallback.
Fallback on provider outages or throttling preserves the same OTP and does
not authorize any new transfer. Explicit recipient rejection is not bypassed.
Both providers must be validated with controlled inboxes before release.

## Actual provider settlement acceptance (29 December 2026)

- Real Privy/Resend + Neon Testnet XLM payout:
  `71cf4f32269872cab08f816ac009032ef848ca6727eeb5471a5071053a8a748d`.
- Real Privy/Resend + Neon Testnet USDC payout:
  `1df67dcc571325f1c463c2c2588b4f2fa2997f549196c6257d2fa465f158e23c`.
- The sender's early refund was rejected by Stellar. The permitted after-expiry
  return was confirmed at `fcc7be1bbf6ac2f25b2cf324c3e11eba6f08d2902a9a6a5a12f927327b2f6a8e`.
- The active Testnet Worker had both SendPulse bindings; a missing historical
  Privy wallet ID was restored without changing signing credentials. For a
  disposable 1.25 USDC claim, the primary provider was deliberately made to
  return HTTP 429; SendPulse actually accepted the exact same OTP. Gmail
  independently received the branded email at 20:44:27 UTC. Wrong OTP and
  unverified payout were rejected; payout succeeded at
  `eda7bea62dbedce567caa6082b9a3bd1038b5633843b4de509feb9f0edaa1efe`
  (ledger 6510682, recipient balance +1.25 USDC); the status call confirmed
  settlement and duplicate execution returned the same hash, one Privy sign
  call. The in-memory test fixture consumed its own outbound code; this was
  not a manual recipient browser/inbox-code-entry test. The temporary test
  handler was removed from the active Worker; normal health returns 200.
- The Mainnet authority remains unactivated (Horizon 404), with readiness
  and new acceptance flags 0. No real funds were used. Mainnet trustline
  setup is now a guarded operator command, with pure unit tests; no Mainnet
  transaction was submitted. This evidence does not replace an independent
  smart-wallet/authority security review or remaining physical-device,
  browser integration, recovery, monitoring and operational checks.

