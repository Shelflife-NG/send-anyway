# Anyway: Privy and Cloudflare operator setup

One Privy Free app and one Cloudflare account support the permanent Anyway
product. Production and Testnet run the same checked-in Worker code, but use
different signing wallets, authorization keys, authority databases, API
tokens and OTP secrets. The app retains its own UI; Privy is a server-side
signer, not a login screen or user-wallet provider. Existing browser and
external wallets are unchanged.

## 1. Privy (one app)

1. Open https://dashboard.privy.io and create one Developer Free app named
   **Anyway**. In App settings copy the app ID and app secret privately.
2. Open Wallet infrastructure > Authorization keys > Create new key.
   Create **Anyway Live Authority** and **Anyway Test Authority**. Save each
   key's ID (owner/quorum ID) and private P-256 authorization key securely.
   They must be different. Never export a Stellar seed or put these in Vercel.
3. Create a Stellar wallet owned by each key using the checked-in helper
   below. Run this from the repository root on PR #7 after npm ci. Create
   one wallet per network, never attach an existing user wallet. If a wallet
   already exists, set its ID instead of creating a second one.

```bash
read -rp 'Network (mainnet or testnet): ' AUTHORITY_NETWORK
read -rp 'Privy App ID: ' PRIVY_APP_ID
read -rsp 'Privy App Secret: ' PRIVY_APP_SECRET; echo
read -rp 'Authorization owner/quorum ID for this network: ' PRIVY_OWNER_ID
read -rsp 'Authorization private key for this network: ' PRIVY_AUTHORIZATION_KEY; echo
export AUTHORITY_NETWORK PRIVY_APP_ID PRIVY_APP_SECRET PRIVY_OWNER_ID PRIVY_AUTHORIZATION_KEY
node scripts/setup-privy-authority.mjs --create
```

Save the two public outputs, PRIVY_WALLET_ID and AUTHORITY_ESCROW_PUBLIC_KEY.
Repeat for the other network with its distinct owner/key. Verify both wallet
IDs and Stellar G addresses are different. The helper uses no real funds.

For Testnet only, while still in the terminal using the Testnet credentials:

```bash
read -rp 'Testnet Privy Wallet ID: ' PRIVY_WALLET_ID
read -rp 'Anyway Testnet USDC issuer G address: ' AUTHORITY_USDC_ISSUER
export PRIVY_WALLET_ID AUTHORITY_USDC_ISSUER
node scripts/setup-privy-authority.mjs --fund-testnet
unset PRIVY_APP_SECRET PRIVY_AUTHORIZATION_KEY
```

This uses Friendbot, then a single Testnet trustline transaction. Mainnet
account activation, reserve, USDC trustline and payout fee funding require real
XLM; do not fund or activate while validating. Use no paid hosting plan.

## 2. Resend (one account, two sending roles)

Go to https://resend.com/domains and verify the actual sending domain. Do not
change DNS if already verified. Under API Keys create a **Sending access**
key restricted to that domain, named Anyway Claim Verification. This goes
only into the authority Worker, never into the Next.js application. Keep the
existing app's sending-only key (or create Anyway App Mail if absent); it
sends claim links and wallet backup emails. Use an additional separate
preview key if possible; API keys do not create additional free email quotas.
Set sender values to a valid verified sender, e.g. Anyway <payments@your-domain>.
Never use a full-access key for app mail.

### SendPulse fallback (existing account)

Resend is primary for the authority code. If Resend is rate-limited,
unavailable or times out, the authority sends the same code via SendPulse.
It does not retry explicit recipient rejections via another provider.
No Brevo integration is required. Use the existing verified SendPulse sender
and SMTP API key (Account settings > API, or SMTP API integration).
Prefer a separate restricted sending key where available. Never put
provider keys in client code. An API acknowledgement is not inbox delivery.

## 3. Cloudflare (one account, two isolated environments)

Open Workers & Pages. The permanent Worker is anyway-email-authority,
with its existing Testnet counterpart anyway-email-authority-testnet.
Settings > Variables and Secrets > Add. Use Secret for credentials; the
same Privy App ID/secret go to both, unique wallet ID and authorization key
and public escrow address go to their matching network.

| Name | Value |
|---|---|
| PRIVY_APP_ID | One Anyway app ID |
| PRIVY_APP_SECRET | Same app secret |
| PRIVY_WALLET_ID | Network-specific wallet ID from helper |
| PRIVY_AUTHORIZATION_KEY | Network-specific P-256 key |
| AUTHORITY_ESCROW_PUBLIC_KEY | Network-specific public G address |
| AUTHORITY_RESEND_KEY | Claim Verification sending key |
| AUTHORITY_EMAIL_FROM | Verified sender address |
| AUTHORITY_SENDPULSE_API_KEY | SendPulse SMTP API key (secret) |
| AUTHORITY_SENDPULSE_EMAIL_FROM | Verified SendPulse sender |

AUTHORITY_NETWORK, AUTHORITY_USDC_ISSUER, AUTHORITY_DATABASE_URL,
AUTHORITY_API_TOKEN and AUTHORITY_OTP_KEY are provisioned separately by
the deployment owner. Do not replace them or mix networks. Mainnet
AUTHORITY_MAINNET_READY=0 and AUTHORITY_ACCEPT_NEW=0 until release review.
The /health endpoint is a configuration check, not proof of live settlement.

For new deployments from source: use wrangler deploy --env="" for the
permanent Worker and wrangler deploy --env testnet for the existing test
environment. Preserve existing secret bindings. Never deploy over a wallet
that still has pending payments with a different key.

## 4. Vercel

Existing app URLs/tokens remain Testnet authority settings:
ANYWAY_MANAGED_ESCROW_URL, ANYWAY_MANAGED_ESCROW_TOKEN. Mainnet gets
ANYWAY_MAINNET_ESCROW_URL, ANYWAY_MAINNET_ESCROW_TOKEN. Both may be configured
on the official production website after validation; ENABLE_MAINNET_EMAIL
is off until release approval. Do not set the same URL or token for the two
networks. SPONSOR_SECRET and mainnet sponsorship are not required for ordinary
direct sends. Keep existing production DATABASE_URL, CLAIM_VAULT_KEY and mail
credentials. Preview has its own database, vault key and sending-only mail
credentials, not the production data. RESEND_API_KEY, EMAIL_FROM, SENDPULSE_API_KEY and SENDPULSE_EMAIL_FROM are app
settings. Never put Privy or authority DB secrets in Vercel.

On Vercel use the existing PR #7 deployment's **Redeploy** action with Preview
selected; do not promote to Production or merge main until checks pass.

## 5. Release gates

Run the database and signer tests, then real Testnet ledger QA. Repeat with
actual Privy, Resend and SendPulse accounts and controlled inboxes, including wrong OTP,
replay, recipient trustline, email outage, expired or failed payout,
record reconciliation, backup/recovery, direct transfers and mobile UI.
Review Worker CPU and quota constraints. The code supports separate
Mainnet passphrase, issuer and credentials, not an automatic authorization
to enable real funds. Mainnet needs a funded authority wallet, trustline,
durable recovery plan, quota/monitoring and independent security review.
The new smart account remains Testnet-only pending Mainnet contract,
fee/funding, recovery and custody verification. Existing standard-wallet
Mainnet direct payments are preserved.
