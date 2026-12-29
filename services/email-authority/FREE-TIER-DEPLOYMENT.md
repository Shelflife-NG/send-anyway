# Privy + Cloudflare: Testnet deployment (no Google Cloud required)

This is the zero-budget alternative to the Google Cloud instructions. It keeps
the existing independent authority schema, deposit checks, OTP, and payout
journal. **It is Testnet-only.** This is not an activation guide for real
money. Use separate accounts and credentials. Do not replace a signing key
if a payment is still waiting, and never export/import a user's wallet seed.

## Before starting

- Privy Developer Free advertises 50,000 signatures/month, up to 500 MAU and
  $1M transaction volume. Check the actual dashboard's terms, whether a
  payment method is required, and overage behavior before making a wallet.
  Do not enable a paid plan or gas sponsorship. Raw signing is supported for
  Stellar. No production credentials have been used to verify this adapter.
- Cloudflare Workers Free advertises 100,000 requests/day and a 10 ms CPU
  allowance per invocation. Deployment bundle is small, but actual CPU
  usage, latency and quota behavior must be measured on a deployed Worker.
  **Do not upgrade Workers to a paid plan to make these tests run.**
- Real Stellar Mainnet transaction fees and applicable account reserves
  cannot be eliminated by free cloud services.

## 1. Neon + Resend

Use the separate database and restricted runtime role in DEPLOYMENT.md step 1.
If you already created it, reuse it and run schema.sql only there. Keep the
existing app's DATABASE_URL unchanged. Create a separate sending-only Resend
API key for a verified domain as in step 2. The app must retain its existing
mail key for link delivery and wallet backup.

## 2. Privy setup

1. At https://dashboard.privy.io create a separate app named
   `Anyway Email Authority Testnet`. Confirm Free plan and no paid features.
2. App settings: obtain App ID and App Secret. Under Wallet infrastructure >
   Authorization keys, create a dedicated key (quorum). Save its owner/quorum
   ID and private authorization key privately. The key must be P-256, encoded
   as the dashboard's wallet-auth key or base64 PKCS8. Do not export a Stellar
   seed. Do not connect this app to your user wallet sign-in.
3. In a terminal in a clean checkout of PR #7, run npm ci. Enter secrets
   interactively; do not paste them in a command line or chat.

```bash
read -rp 'Privy App ID: ' PRIVY_APP_ID
read -rsp 'Privy App Secret: ' PRIVY_APP_SECRET; echo
read -rp 'Privy authorization owner/quorum ID: ' PRIVY_OWNER_ID
read -rsp 'Privy authorization private key: ' PRIVY_AUTHORIZATION_KEY; echo
read -rp 'Anyway preview Testnet USDC issuer public G address: ' AUTHORITY_USDC_ISSUER
export PRIVY_APP_ID PRIVY_APP_SECRET PRIVY_OWNER_ID PRIVY_AUTHORIZATION_KEY AUTHORITY_USDC_ISSUER
node scripts/setup-privy-authority-testnet.mjs --create
```

The command creates one dedicated Stellar account and prints
PRIVY_WALLET_ID and AUTHORITY_ESCROW_PUBLIC_KEY. Save these public identifiers.
If the command fails after returning a wallet ID, inspect that same wallet;
do not repeatedly create wallets. Then use its wallet ID:

```bash
read -rp 'Privy Wallet ID: ' PRIVY_WALLET_ID
export PRIVY_WALLET_ID
node scripts/setup-privy-authority-testnet.mjs --fund-testnet
unset PRIVY_APP_SECRET PRIVY_AUTHORIZATION_KEY
```

This uses Friendbot and one signed Testnet trustline operation. The helper
verifies returned Ed25519 signatures and never uses Mainnet.

## 3. Cloudflare Workers

1. Open https://dash.cloudflare.com > Workers & Pages. Use Workers Free.
2. From the repository root, run:

```bash
npx wrangler@4.177.0 login
npx wrangler@4.177.0 deploy --config services/email-authority/wrangler.toml
```

This deploys only the independent Worker, not the Next.js application. The
Worker returns 503 until configured. In Cloudflare dashboard open
anyway-email-authority-testnet > Settings > Variables and Secrets.
Add all these values as **Secrets** unless marked public:

| Name | Value |
|---|---|
| AUTHORITY_NETWORK | testnet (already in wrangler.toml, public) |
| AUTHORITY_DATABASE_URL | Restricted separate Neon connection string |
| AUTHORITY_API_TOKEN | New random 32-byte base64url string |
| AUTHORITY_OTP_KEY | Another different random 32-byte base64url string |
| AUTHORITY_ESCROW_PUBLIC_KEY | Public G address output by setup helper |
| AUTHORITY_USDC_ISSUER | Public preview Testnet USDC issuer G address |
| AUTHORITY_RESEND_KEY | Separate Resend sending key |
| AUTHORITY_EMAIL_FROM | Verified sender email |
| PRIVY_APP_ID | Privy dedicated app ID |
| PRIVY_APP_SECRET | Privy app secret |
| PRIVY_WALLET_ID | Dedicated Privy wallet ID |
| PRIVY_AUTHORIZATION_KEY | Dedicated P-256 authorization key |

Generate each random token separately using
`node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))'`
in your own terminal or password manager. Never send secrets in chat, commit
them, put them in Vercel public variables, or enable verbose logging.
Save/deploy the Worker. GET its /health URL should respond 200, testnet,
signer privy. This checks configuration only, not database/connectivity or
settlement. POST /action without bearer token must return 401.

## 4. Vercel

Preview only, scoped to this PR branch if possible:

- ANYWAY_MANAGED_ESCROW_URL = Worker HTTPS URL, no trailing /action
- ANYWAY_MANAGED_ESCROW_TOKEN = same AUTHORITY_API_TOKEN as Cloudflare
- ENABLE_MAINNET_SPONSORSHIP = 0

Keep the original app DATABASE_URL, test issuer and Resend settings.
Redeploy Preview. No new migration to the existing app database.

## 5. Validation and operational gates

Run `node --test lib/email-authority.test.mjs lib/privy-authority.test.mjs`.
Run `node scripts/email-authority-testnet-qa.mjs` for actual ledger deposits
and payouts with a simulated Privy and inbox. Then repeat the full flow
against the real deployed Worker and Privy with controlled inboxes, including
XLM, USDC, duplicate claims, wrong OTP, wrong recipient, provider outage,
expired transfer and receipt. Inspect Worker CPU failures on the Free plan.
No signature or mail API is considered operational until that test passes.

The Worker and signer guard reject Mainnet. The smart account is still
preview/Testnet-only. Mainnet needs network-specific escrow configuration,
fee funding, startup and payout failure reconciliation, real-provider tests,
and independent security review. Provisioning these free services does not
alone make the product suitable for real or substantial funds.
