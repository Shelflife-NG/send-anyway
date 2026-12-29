# Anyway: Testnet cloud setup

This guide is for the deployment owner. It does not enable Mainnet email sending or smart wallets. Keep app PR #7 unmerged while validating. A green CI run is not a production release approval.

## 1. Neon (separate authority project)

Leave the existing Anyway app database and its connection string unchanged. Create a new Neon project named `anyway-email-authority-testnet` near the region in which the service will run. On its default database, open SQL Editor and run `services/email-authority/schema.sql` from this branch. Never run this schema against the original app database.

Use the new project's database owner for schema setup, then a restricted runtime role. In a terminal with the Postgres CLI, connect to the new project as owner (use Neon's connection details and enter the password in the prompt, not a command argument). Run the following, using the actual database name for the CONNECT grant:

```sql
CREATE ROLE authority_runtime LOGIN;
GRANT CONNECT ON DATABASE neondb TO authority_runtime;
GRANT USAGE ON SCHEMA public TO authority_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.email_escrows, public.authority_locks, public.authority_resend_proofs
  TO authority_runtime;
```

In psql, run `\password authority_runtime` and enter a strong unique generated password when prompted. Copy the new project's connection string, replacing its username/password with the runtime role/password (URL-encode special characters). Keep SSL enabled. Do not paste this string in chat, Vercel or GitHub. Do not grant the runtime role administrative membership, schema ownership or access to the original app.

## 2. Resend

Use an already verified sender domain; if unverified, follow the DNS instructions in Resend. Create a new API key with sending-only permission restricted to that domain. Keep the existing app mail key separate: it sends the initial payment link and wallet backup, while the authority sends recipient OTP. The authority must never share the app's Resend key. Use controlled inboxes for all tests.

## 3. Google Cloud

Create a **new dedicated Google Cloud project** e.g. `anyway-authority-testnet-<unique>` and attach billing. Enable MFA, set a small billing alert (not a spending cap), and do not add production wallets or existing keys to this project. No AWS subscription or VM is needed.

On GitHub, switch to `security/testnet-escrow-and-wallet-onboarding`, download the branch ZIP from Code > Download ZIP (or clone the branch with authorized GitHub access). Open [Cloud Shell](https://shell.cloud.google.com/), upload the ZIP via its menu and unzip it into a clean temporary directory. Enter that repository root, then run:

```sh
bash scripts/deploy-email-authority-testnet.sh
```

The script prompts for your Google project ID, region, **public** Testnet USDC issuer address (use the one shown on an actual Preview USDC transfer in Stellar Expert), verified Resend sender email, new authority runtime connection string and dedicated Resend API key. Do not supply a Stellar secret seed. It verifies the separate schema before provisioning, enables the APIs, creates separate build and runtime identities, creates a software Ed25519 KMS key, funds its derived G address through Testnet Friendbot, creates the USDC trustline, stores service secrets in Secret Manager, and deploys an HTTPS service on Cloud Run. No real money or production app changes.

The service uses a narrow token because Vercel is external to Google Cloud. Its HTTPS endpoint is publicly reachable, but only authenticated requests can call payment actions. Runtime identity is limited to the one signing key and its four secrets; build identity does not have signing permission. The helper sets min instances zero and max two to limit early hosting cost, not user transactions. This first-deploy helper does not overwrite existing resources, and has not been exercised in a real Google project here. If it fails after provisioning has started, **do not delete or recreate the signing key/secret values or rerun blindly**. Keep the command error (redact tokens, connection strings and email addresses), inspect the existing resources in the Cloud Console, and resume from the failed step using the existing key and secret versions. IAM changes can take a few minutes. The manual steps in README.md remain available.

## 4. Vercel Preview

On the existing Anyway app project, Settings > Environment Variables:

| Name | Value |
|---|---|
| ANYWAY_MANAGED_ESCROW_URL | Cloud Run HTTPS base URL printed by the helper |
| ANYWAY_MANAGED_ESCROW_TOKEN | Secret Manager: `anyway-testnet-api-token`, version 1 |
| ENABLE_MAINNET_SPONSORSHIP | 0 |

Select **Preview only** and scope to the PR branch when available. Keep `DATABASE_URL` on existing separate app preview database, not the authority database. Ensure the existing app's `TEST_ISSUER_SECRET`, `RESEND_API_KEY` and `EMAIL_FROM` are configured in Preview. Never add any authority database or KMS credentials to Vercel, and never use NEXT_PUBLIC for any secret. Redeploy the PR's preview, not Production.

## 5. Verify before merging

- Cloud Run /health returns HTTP 200 and reports Testnet (liveness only); app /api/health reports connected.
- Send XLM and USDC from one Testnet wallet to a controlled inbox, receive the real delivery and independent OTP, claim into a separate ready Testnet wallet. Check the receiver's positive activity, actual ledger balance and one payout hash.
- Test expired/wrong codes, invalid recipient changes, repeated submission, lost network response, expired return, receipt states and backup restore on physical devices.
- Verify a revoked passkey really cannot authorize another on-chain transaction.
- Review the new signer and authority independently, confirm recovery/monitoring and address smart wallet feature parity and Mainnet fee funding. The currently deployed Testnet service intentionally refuses Mainnet operations. No environment variable turns the current smart wallet into a reviewed Mainnet implementation.

After these gates, use a separate production authority project, database, secrets, signing key, Mainnet network configuration and production fee plan. Do not reuse any Testnet KMS key, authority credentials, data or browser passkey account across networks. Do not merge simply to enable a blocked feature.
