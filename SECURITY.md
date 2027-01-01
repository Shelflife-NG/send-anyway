# Anyway security notes

**Current release:** see [README.md](README.md) and [SUBMISSION.md](SUBMISSION.md). Public Mainnet email transfers use the managed authority with production release gates; legacy Testnet authority and sponsor paths remain separate. No independent audit or approval for substantial funds. [SECURITY-RELEASE.md](SECURITY-RELEASE.md) records earlier gates.

## Anyway Wallet private key

- Browser wallet key is encrypted on the device before storage. Anyway servers do not receive the private key.
- Reveal needs the warning tick, then passkey approval where one exists, or the 6-digit wallet PIN. The old reveal password is gone.
- After reveal: copy, download backup, or hide. It auto-hides after 1 minute.
- Anyone with the private key can take the money. Never paste it into a website, chat, or form. Anyway will never ask for it.
- Screenshots, clipboard history, malware, and a stolen unlocked device can leak the key. Keep backup offline.
- External wallets keep their key in that wallet app. Anyway cannot reveal it.

## Threats

- Fake sites and messages asking for the key or claim link.
- Lost device plus lost backup: wallet cannot be recovered.
- Wrong receiver email: recipient is immutable. Resend to original email only; funds can be returned after expiry.
- Claim link is private. Anyone with it and the email code can claim.
- Live email relies on the managed authority, verified email delivery, configured custody bindings and ledger settlement checks.

## Activation and escrow

- Managed email USDC sends reserve a sender-funded XLM allowance. Settlement uses only the necessary account/trustline reserve and network fee; unused XLM returns to the sender. Legacy Testnet sponsor paths are not the Mainnet mechanism.
- Claim escrow key is encrypted server-side. Claim token is hashed at rest.
- The setup allowance is not an Anyway service fee. Pricing is proposed; paid billing is not enforced.

## Cash out roadmap

Cash out is inactive and marked Coming soon. Plan: Owllet Pay Nigeria and wider Africa off-ramp, then research other free API off-ramp routes and compare KYC, fees, limits, settlement, refunds, and support before launch.

## API, keys and privacy

- Developer API keys are shown once, stored hashed in Neon, and can be revoked. A wrong or revoked key is rejected on check, record and read calls.
- Listing, creating or revoking keys, and reading or saving developer config, need a wallet signature proof or the 12-hour owner session it mints. Knowing a public address is not enough.
- Send reads are scoped: full details only for the owning API key, owner session, or the claim link token for that one send. Without proof, receiver email and note are masked.
- Recorded sends, claims and returns are verified against Stellar before status changes, so API calls cannot invent money movement.
- Resend needs a signed proof naming that exact action and send. Early cancel and recipient mutation are rejected. Proof signatures are verified against the sender key; expired proofs fail.
- Webhooks to a developer URL are HMAC SHA-256 signed with that developer's secret over the exact raw body and retried. Anyway's internal receiver verifies the signature and rejects bad ones.
- Developer Resend and webhook secrets are encrypted at rest and never returned to the browser. Developer sends use developer config; wallet sends use Anyway product config.
- Basic rate limits cover check, record, claim, OTP, keys and config calls. The production implementation uses shared database-backed limits when configured; verify the deployed database and failure behavior.
- Privacy Policy and Terms of Service are live at /privacy and /terms, linked from the footer, with tomiwa.tresh@gmail.com as the current contact. Remaining operational hardening, prioritised in WHATS-LEFT.md finalisation plan: legal review, fixed retention and self-service data deletion/export, independent security review/pen test, key rotation and production-access controls, phishing/abuse controls, Resend/SendPulse bounce and complaint webhooks, monitoring/error/provider alerts, support/incident process, billing enforcement if commercial plans launch, authority funding/settlement alerts, backups/restore drill, domain/email authentication and accessibility pass.

## Signing safety

- Sends, swaps, claims, make-ready trustline setup, resend, returns and developer approvals all sign in the user's own wallet. Anyway never holds sender secret keys.
- WalletConnect requests deep-link into the chosen wallet app with the request and session, so the approval screen opens. Opening only the app home screen was a bug and is fixed.
- WalletConnect requests expire after 300 seconds (the protocol minimum) and the local signing wait times out after about 175 seconds with a plain message that nothing was sent, instead of waiting forever.
- Every returned signature is checked before use: right network (Test or Live) and valid signature from the connected address. Wrong account or wrong network is rejected and nothing is submitted.
- LOBSTR is mainnet-only, so it is blocked in Test at connect and signing with a plain reason.
- Developer pages never pop a signing request on page open. Approval happens only from a tapped button.
- Claim page uses the claim's own network without changing the global wallet mode, so a live claim cannot sign on testnet by mistake.
- Wallet access is the account: a wallet signature proves ownership and sends are recorded against that wallet address.
- Email sign-in links a confirmed email to a wallet address (Neon `wallet_email_links`) so the person is recognised and backup can wait until More > Private key after claim. No secret key is stored server-side for this. An email code alone can never approve a transaction, move money, or restore a lost device wallet. On a new phone it only shows which wallet the email belongs to; the person still needs the backup key or that wallet app.
- Anyway browser-wallet approvals (send, swap, claim setup, resend/return proofs, developer approvals, private-key reveal) pass a gate: passkey with WebAuthn user verification required and the challenge bound to the transaction hash, or a 6-digit PIN set on first approval / in More > Transaction approval. PIN is stored only as a PBKDF2-SHA256 digest (210,000 iterations, per-wallet salt) on the device, with 5-try lockout for 5 minutes. Cancelling the gate signs nothing.
- Honest limit: this is a device gate on a classic G-account whose encrypted key and non-exportable device key live in the browser. It stops casual use of an unlocked phone/browser, but malware or a stolen unlocked device with the PIN/passkey can still approve. It is not a Soroban smart-contract wallet and has no guardian recovery, spending limits, or session keys yet.

## Passkey smart wallet research (24 Dec 2026)

Options checked before choosing the current gate; none installed, because each changes custody or needs audit/relayer work first:

- Stellar Smart Account Kit (github.com/stellar/smart-account-kit): SDF SDK for OpenZeppelin smart-account contracts, context rules, thresholds, spending limits, passkey/Ed25519/policy signers. Best long-term ZKsync-SSO-like route: C-address account, passkey signer, guardian/recovery signer, session limits. Needs contract deployment, relayer/fee sponsorship, indexer for credential-to-account lookup, and migration from G-accounts. Source: https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets
- Stellar Passkey Kit (github.com/stellar/passkey-kit): own smart-wallet contract, flat signer map. Its repo states contract and SDKs are not independently audited. Do not guard real value with it yet. Same source as above.
- SoroPass (@soropass/core): passkey smart accounts layer, deployer pays deploy fee, indexer resolves credential to account. Newer, smaller track record; vet author, code, relayer and indexer trust before any install. Source: https://docs.soropass.dev/docs/quickstart
- Stellar Disbursement Platform embedded wallets: passkey smart-contract wallet per receiver, invitation by email/SMS, OTP identity check. Limits in Stellar docs: one passkey, lose it and access is lost, cannot send directly to exchanges, no built-in off-ramp. Built for disbursements, not a general wallet. Source: https://legacydocs.stellar.org/docs/platforms/stellar-disbursement-platform/admin-guide/embedded-wallets
- Blux: email/social/passkey login creates a classic G-account that Blux manages; its FAQ says those accounts are currently Blux-managed custodial accounts with encrypted key material in Blux backend. Fast onboarding, custody trade-off, provider dependency. Source: https://blux.cc/faq
- Privy: email/social/passkey embedded wallets including Stellar, key shares/enclave model, export possible. Provider dependency and login-method loss still means no recovery if every method is lost. Sources: https://docs.privy.io/recipes/user-help-center and https://docs.privy.io/user-management/users/managing-users/supporting-your-users
- ZKsync SSO pattern worth copying later: passkey smart account, session keys with limits, guardian recovery with timelock, OIDC/Google recovery validator. On Stellar that maps to Smart Account Kit context rules plus a recovery signer/guardian policy, not email-code custody.

Decision now: keep self-custody G-account, email link for recognition, passkey/PIN approval gate, deferred backup in settings. Roadmap: Smart Account Kit pilot on testnet with recovery signer and spending-limit policy before any mainnet migration.

## Versioned encrypted backup

- New backups use a generated 128-bit recovery code, PBKDF2-SHA256 (600,000 iterations) and AES-GCM. Codes are separate from device approval PINs, not sent to the backend, and not saved locally.
- Legacy PIN ciphertext remains decryptable after email verification; upgrade in Settings. Email verification cannot prevent offline guessing of a stolen legacy backup.
- Saving requires wallet signature proof and a verified linked email. New backups are version 2, stored in the existing ciphertext column.
- Promo email consent stays opt-in. The user should test backup recovery on another device before removing existing recovery material.

## Production security review — 26 Dec 2026

**Not a security certification. Do not treat this wallet as ready for substantial real-money funds until the following launch blockers are resolved.**

- **High: backup entropy.** `lib/encrypted-backup.ts` encrypts backups with PBKDF2 (600,000 iterations) and AES-GCM, but the six-digit PIN has only 1,000,000 possible values. A stolen backup ciphertext can be guessed offline; OTP and API rate limits do not apply. Version 2 backups and legacy restore are now implemented; actual-device restore and upgrading legacy backups remain launch gates. Never silently invalidate existing backups.
- **High: browser-origin compromise.** A malicious same-origin script could access the IndexedDB wallet or invoke signing/decryption. A non-exportable device key and local PIN/passkey approval are not hardware-enforced transaction authorization. Current CSP restricts embedding and forms, not script sources. Deploy and test a nonce-based script CSP (report-only first), reduce third-party scripts, review all HTML sinks and dependencies, and independently audit the signer.
- **High: funds reconciliation.** Verify escrow release/cancellation, direct sends, claims, fee sponsorship and record recovery under concurrent requests, ambiguous Horizon submission and DB failure. Confirm against real testnet balances and transactions; fixtures alone are not sufficient. A direct confirmed payment cannot be reversed.
- **Operational:** enforce least-privilege Neon/Vercel access, rotate secrets, test restore and reconciliation, establish monitoring/alerting and dependency scanning. Continue real-device verification and monitor the public Mainnet rollout.

Existing protections: local encrypted wallet, approval gate, signature verification, hashed API keys, masked records, claim-token hashing, owner sessions, and shared rate limits. These reduce specific risks but do not remove the outstanding risks above.

References: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html and https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html.
