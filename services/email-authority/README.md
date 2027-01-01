# Independent email claim authority

This service is a separate trust boundary, not a second Next.js API route. The main app has a narrow HTTPS service token, not the KMS key, independent OTP secret, database credentials or mail credential. The current Cloudflare Worker authority serves managed email transfers on both networks with separate credentials and Mainnet release controls. The Google Cloud deployment below is the historical Testnet alternative, not the production Mainnet setup. Legacy records and ordinary direct transfers retain their existing paths.

## Historical Google Cloud Testnet deployment

1. Create a **separate** Neon database/branch not writable by the Next app; run this directory's schema.sql (not the application schema). Create a restricted runtime role permitted to read/write only the authority tables.
2. Use Google Cloud KMS asymmetric Ed25519 signing. Create a dedicated key version and derive the corresponding Stellar G address from the Ed25519 public key. Fund/activate that address on Testnet and add the correct Testnet USDC trustline. Keep enough Testnet XLM for atomic claim/payout fees. Do not use an existing wallet secret or fund Mainnet.
3. Deploy the Dockerfile from the repository root to an HTTPS service such as Cloud Run. Assign a dedicated service account with asymmetric-sign permission on that one KMS key version, not project-wide KMS admin. The service gets short-lived workload identity tokens from the metadata server. Restrict network access and rotate the service token; do not grant app IAM access to KMS. Configure the service's own mail key and verified domain.
4. Service environment (secrets in the host's secret manager, not Git):
   - AUTHORITY_DATABASE_URL
   - AUTHORITY_API_TOKEN (random 32-byte base64url)
   - AUTHORITY_OTP_KEY (different random 32-byte base64url)
   - AUTHORITY_ESCROW_PUBLIC_KEY (G address, public)
   - AUTHORITY_KMS_KEY_VERSION (full projects/.../cryptoKeyVersions/... resource)
   - AUTHORITY_USDC_ISSUER (same **public Testnet issuer** as app)
   - AUTHORITY_RESEND_KEY, AUTHORITY_EMAIL_FROM
5. Set the **Preview** app's ANYWAY_MANAGED_ESCROW_URL (HTTPS service base URL) and ANYWAY_MANAGED_ESCROW_TOKEN (same service token). Never use NEXT_PUBLIC for these. Testnet deposits fail before broadcast if the escrow account is not funded and ready. Existing app schema is unchanged.
6. Test with controlled mail inbox. Sender reviews amount and email, signs a deposit with reservation hash in memo. Service binds exact signed deposit then verifies actual ledger result and claimant predicates. Recipient receives a short-lived OTP from the independent service. The service constructs precisely one atomic claim-and-payment, persists the signed envelope and hash before broadcast and reconciles a retry against that original hash. Resend requires sender proof and cannot alter the recipient or overwrite an active grant. The app independently verifies on-chain settlement before recording it.

Run `node --test lib/email-authority.test.mjs` (local database and mocked KMS/mail/ledger) and `node scripts/email-authority-testnet-qa.mjs` (real Stellar Testnet, simulated KMS and controlled inbox). Never point the test at Mainnet. Physical and actual credit-asset interoperability / deployment tests remain required. The separate Testnet-only signer deliberately refuses Mainnet requests. Treat this Google Cloud path as a Testnet-only alternative; it is not the current Cloudflare production deployment. Independent review is still outstanding. A failed/expired signed payout requires ledger reconciliation before any new envelope can be authorized; do not blind-retry or edit DB rows.

### Testnet KMS account setup helper

After creating a dedicated Ed25519 Cloud KMS key, install the repo dependencies and authenticate a narrowly scoped setup operator with Google Cloud CLI. Set `AUTHORITY_KMS_KEY_VERSION` to the full key resource and `AUTHORITY_USDC_ISSUER` to the app's Testnet issuer **public address**, then run:

```sh
node scripts/setup-email-authority-testnet.mjs
node scripts/setup-email-authority-testnet.mjs --fund-testnet
```

The first command derives the public address without any transaction. The second uses Friendbot and the KMS key to sign only a Testnet trustline setup. No private key is exported. The service uses this address and needs only narrow online signing permission. This helper has not been executed against a real Cloud KMS project here (no cloud IAM access).

For a guided first deployment, follow [DEPLOYMENT.md](./DEPLOYMENT.md) and run `bash scripts/deploy-email-authority-testnet.sh` from a clean checkout in Cloud Shell. This is a Testnet-only operator helper; it has not been run against a real Google Cloud account here.


### Zero-budget option (recommended for Testnet)

Use [FREE-TIER-DEPLOYMENT.md](./FREE-TIER-DEPLOYMENT.md) for the Privy raw-signing
adapter and Cloudflare Workers deployment; no Google Cloud resources required.
The shared authority core and SQL schema are unchanged. Existing Google
instructions are retained only as an alternative. Both providers are
Testnet-only; no wallet address change or automatic escrow migration.


### Email USDC setup allowance and automatic refund

For eligible email USDC payments, the authority quotes three Stellar base reserves plus a maximum 0.00007 XLM claim fee allowance. At a 0.5 XLM base reserve that is 1.50007 XLM: 1 XLM for a new account, 0.5 XLM for its USDC trustline, and 0.00007 XLM for the claim. The initial two-operation deposit has a separate minimum 0.00002 XLM fee. Two waiting claimable balances also temporarily lock four base reserves (2 XLM today) in the sender's account until claim or reclaim; this is not charged as a fee.

The recipient receives the full quoted USDC. On claim the authority verifies the receiving wallet and uses only the missing reserve and exact settlement fee, returning all unused XLM to the original sender atomically. At the minimum fee bid, a fresh wallet uses 1.5 XLM reserve + 0.00006 XLM fee (refund 0.00001 XLM); a USDC-ready wallet uses 0 reserve + 0.00004 XLM fee (refund 1.50003 XLM). Partial setup uses only the shortfall. The reserve belongs to the recipient wallet and is not spendable while required. Fees and reserve amounts depend on network parameters; congestion can delay settlement rather than silently increase the signed fee. Expired unclaimed transfers can be reclaimed by the sender from Activity (both balances, separate reclaim fee).

See the in-app [network fees guide](https://anyway.treshtech.dev/blog/network-fees).
